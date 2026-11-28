import { randomUUID } from "node:crypto";
import { createUIMessageStream, createUIMessageStreamResponse } from "ai";
import { z } from "zod";
import type { Db } from "../db/client";
import { crossSiteRefusal } from "../request-origin";
import { demoReply, type DemoReply } from "./demo-model";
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
  .object({ messages: z.array(message).min(1).max(MAX_MESSAGES) })
  .strict();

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
  const allowance = await consumeDemoAllowance(db, visitor, "demo_message", {
    now,
    env,
  });
  if (!allowance.ok)
    return refuse(429, allowance.reason, demoLimitMessage(allowance), {
      "retry-after": String(allowance.retryAfter),
    });

  // Earlier messages are only context; the scripted model answers the last question.
  return streamReply(demoReply({ question: last.text }));
}

/** Writes a reply as the studio's UI message parts (text, then one part per citation). */
export function streamReply(reply: DemoReply): Response {
  const stream = createUIMessageStream({
    execute: ({ writer }) => {
      const id = `demo-${randomUUID()}`;
      writer.write({ type: "start", messageId: id });
      writer.write({ type: "text-start", id: `${id}-text` });
      writer.write({ type: "text-delta", id: `${id}-text`, delta: reply.text });
      writer.write({ type: "text-end", id: `${id}-text` });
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
