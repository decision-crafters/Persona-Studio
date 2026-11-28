import { randomUUID } from "node:crypto";
import { createUIMessageStream, createUIMessageStreamResponse } from "ai";
import { z } from "zod";
import type { Db } from "../db/client";
import { crossSiteRefusal } from "../request-origin";
import {
  MAX_TOKEN_LENGTH,
  signApproval,
  verifyApproval,
} from "./approval-token";
import { demoReply, type DemoReply, type ToolOutcome } from "./demo-model";
import { LearnError, searchLearn } from "./learn-tool";
import { consumeDemoAllowance, demoLimitMessage } from "./limits";
import { isDemoEnabled } from "./switch";
import { visitorKey } from "./visitor";

/**
 * POST /api/demo/chat (016 contracts/demo-chat.md): the public sandbox's request
 * pipeline. No session and no owner. The visitor's browser holds the conversation and
 * sends the last messages with each request; the server answers with the scripted demo
 * model and stores nothing but rate-limit counters (FR-011).
 *
 * Order of checks: same origin, the switch, the body, the visitor key, the limits.
 * Nothing here logs message text, the IP address or the visitor key.
 */
type Env = Record<string, string | undefined>;

export const MAX_BODY_BYTES = 64 * 1024;
export const MAX_MESSAGE = 8000;
const MAX_MESSAGES = 12;

const message = z
  .object({
    role: z.enum(["user", "assistant"]),
    text: z.string().min(1),
  })
  .strict();
const body = z
  .object({
    messages: z.array(message).min(1).max(MAX_MESSAGES),
    /** The visitor's answer to a pending approval card (R4). */
    approval: z
      .object({
        token: z.string().min(1).max(MAX_TOKEN_LENGTH),
        approved: z.boolean(),
      })
      .strict()
      .optional(),
  })
  .strict();

const TOOL_CALL_ID = "demo-learn";
const TOOL_NAME = "learn_search";

function refuse(
  status: number,
  code: string,
  message: string,
  headers?: Record<string, string>,
) {
  return Response.json({ error: { code, message } }, { status, headers });
}

export async function handleDemoChat(
  request: Request,
  {
    db,
    env = process.env,
    now = new Date(),
  }: { db: Db; env?: Env; now?: Date },
): Promise<Response> {
  const crossSite = crossSiteRefusal(request);
  if (crossSite) return crossSite;

  if (!(await isDemoEnabled(db)))
    return refuse(404, "demo_off", "The demo isn't available right now.");

  const raw = await request.text();
  if (Buffer.byteLength(raw) > MAX_BODY_BYTES)
    return refuse(413, "too_long", "That request is too long.");
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return refuse(400, "invalid_input", "That request couldn't be read.");
  }
  const parsed = body.safeParse(json);
  if (!parsed.success)
    return refuse(400, "invalid_input", "That request couldn't be read.");
  const { messages } = parsed.data;
  const last = messages.at(-1)!;
  if (last.role !== "user")
    return refuse(400, "invalid_input", "The last message must be yours.");
  if (messages.some((m) => m.text.length > MAX_MESSAGE))
    return refuse(
      413,
      "too_long",
      `Messages can be up to ${MAX_MESSAGE.toLocaleString("en")} characters.`,
    );

  const visitor = visitorKey(request.headers, { env, now });

  // An answer to an approval card is not a new message: it charges the lookup limits
  // only, and only when approved (analyze A1).
  const approval = parsed.data.approval;
  if (approval) {
    const verified = verifyApproval(approval.token, { visitor, now, env });
    if (!verified.ok || verified.query !== lookupQuery(last.text))
      return refuse(
        400,
        "approval_invalid",
        "That approval isn't valid any more. Ask again.",
      );
    let outcome: ToolOutcome;
    if (!approval.approved)
      outcome = { status: "declined", query: verified.query };
    else {
      const lookup = await consumeDemoAllowance(db, visitor, "demo_lookup", {
        now,
        env,
      });
      if (!lookup.ok)
        return refuse(429, lookup.reason, demoLimitMessage(lookup), {
          "retry-after": String(lookup.retryAfter),
        });
      try {
        outcome = {
          status: "approved",
          query: verified.query,
          results: await searchLearn(verified.query, { env }),
        };
      } catch (e) {
        if (!(e instanceof LearnError)) throw e;
        outcome = { status: "error", query: verified.query };
      }
    }
    return streamReply(demoReply({ question: last.text, tool: outcome }), {
      outcome,
    });
  }

  const allowance = await consumeDemoAllowance(db, visitor, "demo_message", {
    now,
    env,
  });
  if (!allowance.ok)
    return refuse(429, allowance.reason, demoLimitMessage(allowance), {
      "retry-after": String(allowance.retryAfter),
    });

  // Earlier messages are only context; the scripted model answers the last question.
  const reply = demoReply({ question: last.text });
  return streamReply(reply, {
    approvalToken: reply.toolCall
      ? signApproval({ query: reply.toolCall.query, visitor, now, env })
      : undefined,
  });
}

/** The query a lookup runs, from the question (the same cap as the demo model). */
function lookupQuery(question: string) {
  return question.trim().slice(0, 200);
}

/**
 * Writes a reply as the studio's UI message parts: the lookup's outcome (when answering a
 * card), the text, the approval request (when the reply asks to look something up), and
 * one part per citation.
 */
export function streamReply(
  reply: DemoReply,
  {
    approvalToken,
    outcome,
  }: { approvalToken?: string; outcome?: ToolOutcome } = {},
): Response {
  const stream = createUIMessageStream({
    execute: ({ writer }) => {
      const id = `demo-${randomUUID()}`;
      writer.write({ type: "start", messageId: id });
      if (outcome) {
        writer.write({
          type: "tool-input-available",
          toolCallId: TOOL_CALL_ID,
          toolName: TOOL_NAME,
          input: { query: outcome.query },
        });
        if (outcome.status === "declined")
          writer.write({
            type: "tool-output-denied",
            toolCallId: TOOL_CALL_ID,
          });
        else if (outcome.status === "error")
          writer.write({
            type: "tool-output-error",
            toolCallId: TOOL_CALL_ID,
            errorText: "Microsoft Learn couldn't be reached.",
          });
        else
          writer.write({
            type: "tool-output-available",
            toolCallId: TOOL_CALL_ID,
            output: { results: outcome.results },
          });
      }
      writer.write({ type: "text-start", id: `${id}-text` });
      writer.write({ type: "text-delta", id: `${id}-text`, delta: reply.text });
      writer.write({ type: "text-end", id: `${id}-text` });
      if (reply.toolCall && approvalToken) {
        writer.write({
          type: "tool-input-available",
          toolCallId: TOOL_CALL_ID,
          toolName: TOOL_NAME,
          input: { query: reply.toolCall.query },
        });
        writer.write({
          type: "tool-approval-request",
          approvalId: approvalToken,
          toolCallId: TOOL_CALL_ID,
        });
      }
      for (const c of reply.citations)
        writer.write({
          type: "data-citation",
          id: `cit-${c.citationId}`,
          data: c,
        });
      writer.write({
        type: "message-metadata",
        messageMetadata: { grounded: reply.grounded, model: "demo:scripted" },
      });
      writer.write({ type: "finish" });
    },
  });
  return createUIMessageStreamResponse({ stream });
}
