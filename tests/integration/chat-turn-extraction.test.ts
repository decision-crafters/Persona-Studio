import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { rateLimitCounters } from "@/lib/server/db/schema";
import { createMockChatModel } from "@/lib/server/ai/mock-model";
import { runChatTurn } from "@/lib/server/chat/handle-chat";
import { listMessages } from "@/lib/server/repos/conversations";
import { seedCitedConversation } from "./helpers";

/**
 * 012 PR3 (T007, T013): the chat turn runs without an HTTP request, for scheduled runs.
 * `handleChat` keeps its behaviour (the whole chat suite still passes); these check what
 * a caller without a request needs: error codes instead of responses, a `done` signal
 * once the reply is saved, the trigger, and a choice of rate-limit allowance.
 */
const model = createMockChatModel();

describe("runChatTurn", () => {
  it("returns a code, not a response, when the conversation isn't found", async () => {
    const { db, ownerId, personaId } = await seedCitedConversation();
    const r = await runChatTurn(
      { db, ownerId, model },
      {
        conversationId: "missing",
        personaId,
        message: {
          id: "m-x",
          role: "user",
          parts: [{ type: "text", text: "hi" }],
        },
      },
      { signal: new AbortController().signal },
    );
    expect(r).toMatchObject({ ok: false, status: 404, code: "not_found" });
  });

  it("streams a reply, resolves done once it is saved, and marks a scheduled message", async () => {
    const { db, ownerId, personaId, conversationId } =
      await seedCitedConversation();
    const r = await runChatTurn(
      { db, ownerId, model },
      {
        conversationId,
        personaId,
        message: {
          id: "m-sched",
          role: "user",
          parts: [{ type: "text", text: "When was the lamp relit?" }],
        },
      },
      {
        signal: new AbortController().signal,
        trigger: "schedule",
        rateAction: null,
      },
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const reader = r.stream.getReader();
    while (!(await reader.read()).done) {
      // read to the end
    }
    await r.done;
    const messages = await listMessages(db, ownerId, conversationId);
    const user = messages.find((m) => m.id === "m-sched")!;
    expect(user.metadata).toMatchObject({ trigger: "schedule" });
    expect(messages.at(-1)!.role).toBe("assistant");
    // No allowance was charged: a scheduled run is charged once, when it is claimed.
    const counters = await db
      .select()
      .from(rateLimitCounters)
      .where(
        and(
          eq(rateLimitCounters.ownerId, ownerId),
          eq(rateLimitCounters.action, "chat_reply"),
        ),
      );
    const before = counters.reduce((n, c) => n + c.count, 0);
    expect(before).toBe(1); // only the seeded conversation's own reply
  });
});
