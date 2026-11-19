import { WorkflowAgent } from "@ai-sdk/workflow";
import { isStepCount, jsonSchema, tool } from "ai";
import { getWritable } from "workflow";
import { z } from "zod";
import { ModelRef } from "../model-ref";
import {
  beginRunDurable,
  composeBriefDurable,
  failRunDurable,
  finishRunDurable,
  readPageDurable,
  runStateDurable,
  searchDurable,
  takeNoteDurable,
} from "./workflow-steps";

/**
 * A research run (007 T029, contracts/run-engine.md). Orchestration only: every database,
 * Blob, MCP, fetch and model call happens in a step. The agent has exactly three tools;
 * planted text in a page can't add one (research R8). It stops at the step budget or when
 * a tool reports the owner's stop, then composes the brief from the notes.
 */
export async function researchWorkflow(runId: string) {
  "use workflow";
  let begun: Awaited<ReturnType<typeof beginRunDurable>>;
  try {
    begun = await beginRunDurable(runId);
  } catch (e) {
    // Retries are spent (a source that needs signing in again, for example): end the
    // run with the reason instead of leaving it queued.
    await failRunDurable(
      runId,
      e instanceof Error ? e.message : "The research run couldn't start.",
    );
    return { status: "failed" as const };
  }
  if ("skip" in begun) return { skipped: true };
  const agent = new WorkflowAgent({
    model: new ModelRef(begun.modelId),
    instructions: begun.instructions,
    tools: {
      search: tool({
        description: begun.searchTool.description,
        inputSchema: jsonSchema(
          begun.searchTool.inputSchema as Parameters<typeof jsonSchema>[0],
        ),
        execute: async (input, { toolCallId }) =>
          searchDurable(runId, toolCallId, input as Record<string, unknown>),
      }),
      read_page: tool({
        description: "Capture one web page's text by its URL.",
        inputSchema: z.object({ url: z.string() }),
        execute: async (input, { toolCallId }) =>
          readPageDurable(runId, toolCallId, input),
      }),
      take_note: tool({
        description:
          "Record a quote copied verbatim from a page you read, with that page's id.",
        inputSchema: z.object({
          pageId: z.string(),
          quote: z.string(),
          note: z.string().optional(),
        }),
        execute: async (input, { toolCallId }) =>
          takeNoteDurable(runId, toolCallId, input),
      }),
    },
    stopWhen: [
      isStepCount(begun.limits.maxSearches + begun.limits.maxPages + 12),
      // A tool reported the owner's stop (research R9), or the search failed the run.
      ({ steps }) =>
        (steps.at(-1)?.toolResults ?? []).some((r) => {
          const o = r.output as
            { stopped?: boolean; failed?: string } | undefined;
          return o?.stopped === true || typeof o?.failed === "string";
        }),
    ],
  });
  try {
    await agent.stream({
      messages: [{ role: "user", content: begun.question }],
      writable: getWritable(),
    });
  } catch (e) {
    await failRunDurable(
      runId,
      e instanceof Error ? e.message : "The research run failed.",
    );
    return { status: "failed" as const };
  }
  const state = await runStateDurable(runId);
  // A refused search already failed the run with its reason and kept the findings.
  if (state.failed) return { status: "failed" as const };
  await composeBriefDurable(runId, {
    incomplete: state.stopped || state.limitReached,
  });
  const status = state.stopped ? ("stopped" as const) : ("complete" as const);
  await finishRunDurable(runId, status);
  return { status };
}
