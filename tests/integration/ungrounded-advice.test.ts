import { beforeAll, describe, expect, it } from "vitest";
import { createMockChatModel } from "@/lib/server/ai/mock-model";
import { getDb } from "@/lib/server/db/client";
import { createPersona } from "@/lib/server/repos/personas";
import {
  createConversation,
  listMessages,
} from "@/lib/server/repos/conversations";
import { handleChat } from "@/lib/server/chat/handle-chat";
import { seedUser } from "./helpers";
import { chunksOfStream, roomCtx, setupRoom } from "./rooms-helpers";

/**
 * Bug ungrounded-advice-not-refused (#18): with nothing in a persona's knowledge, a reply
 * that gives advice anyway is flagged (`refusal: false`), so the page can say plainly that
 * it isn't from the persona's sources. A refusal is `refusal: true`. A message that asks
 * for nothing (a preference, a greeting) isn't checked. The check is code, so the same
 * reply gets the same flag in every room.
 */
process.env.RATE_LIMIT_CHAT_PER_10_MIN = "200";
const ADVICE =
  "Yes, add the second machine: queues at peak hours will pay for it.";
const QUESTION =
  "Should this fictional cafe add a second espresso machine this quarter, and why?";

async function chatOnce(
  ownerId: string,
  personaId: string,
  text: string,
  model = createMockChatModel(),
) {
  const db = await getDb();
  const conv = await createConversation(db, ownerId, personaId);
  const res = await handleChat(
    new Request("http://test/api/chat", {
      method: "POST",
      body: JSON.stringify({
        conversationId: conv.id,
        personaId,
        message: {
          id: crypto.randomUUID(),
          role: "user",
          parts: [{ type: "text", text }],
        },
      }),
    }),
    { db, ownerId, model, embed: async () => null },
  );
  expect(res.status).toBe(200);
  await res.text();
  const saved = await listMessages(db, ownerId, conv.id);
  return saved.at(-1)!.metadata as Record<string, unknown>;
}

describe("ungrounded advice is flagged (#18)", () => {
  let ownerId: string;
  let personaId: string;
  beforeAll(async () => {
    ownerId = await seedUser();
    personaId = (
      await createPersona(await getDb(), ownerId, { name: "Consultant" })
    ).id;
  });

  it("flags advice given with no passages", async () => {
    const meta = await chatOnce(
      ownerId,
      personaId,
      QUESTION,
      createMockChatModel(ADVICE),
    );
    expect(meta).toMatchObject({ grounded: false, refusal: false });
  });

  // Refusals from the production checks of 2026-11-29 that wrongly got the notice (test.md).
  it.each([
    "I'm sorry — nothing in my sources covers whether a neighbourhood cafe should add a second espresso machine, so I can't give you a recommendation on it.",
    "That's a call I'd normally have opinions about — loud ones — but my sources don't cover whether your neighbourhood cafe should add a second machine this quarter, so I can't give you a recommendation or the reasoning behind one.",
  ])("records %j as a refusal", async (reply) => {
    const meta = await chatOnce(
      ownerId,
      personaId,
      QUESTION,
      createMockChatModel(reply),
    );
    expect(meta).toMatchObject({ grounded: false, refusal: true });
  });

  it("records a refusal as one", async () => {
    const meta = await chatOnce(ownerId, personaId, QUESTION);
    expect(meta).toMatchObject({ grounded: false, refusal: true });
  });

  it("doesn't check a message that asks for nothing", async () => {
    const meta = await chatOnce(
      ownerId,
      personaId,
      "I prefer short answers.",
      createMockChatModel("Noted, I'll keep it short."),
    );
    expect(meta.grounded).toBe(false);
    expect(meta).not.toHaveProperty("refusal");
  });

  it("gives the same flag in two rooms", async () => {
    const flags: unknown[] = [];
    for (let i = 0; i < 2; i++) {
      const ctx = await setupRoom(["Ada", "Bram"]);
      const room = roomCtx(
        ctx.db,
        ctx.ownerId,
        ctx.roomId,
        createMockChatModel(ADVICE),
      );
      const r = await room.start({ text: QUESTION });
      if (!r.ok) throw new Error(r.error.message);
      for (const id of [ctx.personas.Ada, ctx.personas.Bram]) {
        const chunks = await chunksOfStream(
          await room.turn(r.data.roundId, id),
        );
        const meta = chunks.find((c) => c.type === "message-metadata");
        flags.push(
          (meta?.messageMetadata as Record<string, unknown> | undefined)
            ?.refusal,
        );
      }
    }
    expect(flags).toEqual([false, false, false, false]);
  });
});
