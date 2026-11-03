import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { createPersona } from "@/lib/server/repos/personas";
import { createConversation } from "@/lib/server/repos/conversations";
import {
  claimCall,
  decideCall,
  finishCall,
  getCall,
  hashArgs,
  insertPendingCall,
} from "@/lib/server/repos/tool-calls";
import { seedUser } from "./helpers";

/** T072: each approval is decided once and each approved call runs at most once (FR-023, SC-004). */
describe("tool call claims", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let personaId: string;
  let conversationId: string;

  beforeAll(async () => {
    db = await getDb();
    ownerId = await seedUser();
    personaId = (await createPersona(db, ownerId, { name: "Wren" })).id;
    conversationId = (await createConversation(db, ownerId, personaId)).id;
  });

  async function pending(args: Record<string, unknown> = { title: "x" }) {
    const toolCallId = `call-${randomUUID()}`;
    const approvalId = `appr-${randomUUID()}`;
    const row = await insertPendingCall(db, ownerId, {
      conversationId,
      messageId: `m-${randomUUID()}`,
      personaId,
      toolId: "tool-1",
      toolCallId,
      approvalId,
      args,
    });
    return { row: row!, approvalId };
  }

  it("stores a pending call once, with a canonical args hash", async () => {
    const { row } = await pending({ b: 1, a: { d: 2, c: 3 } });
    expect(row.status).toBe("pending");
    expect(row.argsHash).toBe(hashArgs({ a: { c: 3, d: 2 }, b: 1 }));
    expect(hashArgs({ a: 1 })).not.toBe(hashArgs({ a: 2 }));
  });

  it("accepts only one of several concurrent decisions", async () => {
    const { approvalId } = await pending();
    const results = await Promise.all([
      decideCall(db, ownerId, { conversationId, approvalId, approved: true }),
      decideCall(db, ownerId, { conversationId, approvalId, approved: false }),
      decideCall(db, ownerId, { conversationId, approvalId, approved: true }),
    ]);
    const winners = results.filter(Boolean);
    expect(winners).toHaveLength(1);
    expect(winners[0]!.decidedAt).toBeInstanceOf(Date);
  });

  it("lets exactly one of several concurrent claims run an approved call", async () => {
    const { row, approvalId } = await pending();
    await decideCall(db, ownerId, {
      conversationId,
      approvalId,
      approved: true,
    });
    const claims = await Promise.all(
      Array.from({ length: 5 }, () => claimCall(db, ownerId, row.id)),
    );
    expect(claims.filter(Boolean)).toHaveLength(1);
    await finishCall(db, ownerId, row.id, { result: { text: "done" } });
    // A replay finds the stored result and can't claim again.
    expect(await claimCall(db, ownerId, row.id)).toBeNull();
    expect(await getCall(db, ownerId, row.id)).toMatchObject({
      status: "completed",
      result: { text: "done" },
    });
  });

  it("never runs a declined call, and a declined call stays declined", async () => {
    const { row, approvalId } = await pending();
    await decideCall(db, ownerId, {
      conversationId,
      approvalId,
      approved: false,
    });
    expect(await claimCall(db, ownerId, row.id)).toBeNull();
    expect(
      await decideCall(db, ownerId, {
        conversationId,
        approvalId,
        approved: true,
      }),
    ).toBeNull();
    expect((await getCall(db, ownerId, row.id))!.status).toBe("declined");
  });

  it("never runs a call that is still pending", async () => {
    const { row } = await pending();
    expect(await claimCall(db, ownerId, row.id)).toBeNull();
  });

  it("records a failure with its error", async () => {
    const { row, approvalId } = await pending();
    await decideCall(db, ownerId, {
      conversationId,
      approvalId,
      approved: true,
    });
    await claimCall(db, ownerId, row.id);
    await finishCall(db, ownerId, row.id, { error: "Notes service is down." });
    expect(await getCall(db, ownerId, row.id)).toMatchObject({
      status: "failed",
      error: "Notes service is down.",
    });
  });

  it("scopes decisions to the owner and the conversation", async () => {
    const { approvalId } = await pending();
    const stranger = await seedUser("Stranger");
    expect(
      await decideCall(db, stranger, {
        conversationId,
        approvalId,
        approved: true,
      }),
    ).toBeNull();
    expect(
      await decideCall(db, ownerId, {
        conversationId: "another-conversation",
        approvalId,
        approved: true,
      }),
    ).toBeNull();
  });
});
