import { randomBytes } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { encryptSecret } from "@/lib/server/crypto";
import { createPersona } from "@/lib/server/repos/personas";
import {
  acceptDrift,
  deleteToolSource,
  getToolSource,
  getToolWithSource,
  insertToolSource,
  listPersonaTools,
  setToolPermissionRow,
  syncTools,
  toToolSourceDTO,
  updateToolSourceRow,
} from "@/lib/server/repos/tools";
import { createFakeMcp } from "../fake-mcp/server";
import { seedUser } from "./helpers";

/** T077, T080: owner-scoped tool repositories, classification sync and drift. */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");

async function listedTools(driftLookup = false) {
  const fake = createFakeMcp({ driftLookup });
  const res = await fake.handle(
    new Request("http://fake/mcp", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    }),
  );
  return ((await res.json()) as { result: { tools: [] } }).result.tools;
}

describe("tool repositories", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let otherOwner: string;
  let personaId: string;
  let sourceId: string;

  beforeAll(async () => {
    db = await getDb();
    ownerId = await seedUser();
    otherOwner = await seedUser("Someone else");
    personaId = (await createPersona(db, ownerId, { name: "Wren" })).id;
    const source = await insertToolSource(db, ownerId, {
      personaId,
      name: "Fake notes",
      url: "http://localhost:4010/mcp",
      transport: "http",
      authHeaderName: "Authorization",
      authHeaderCiphertext: encryptSecret("Bearer secret-token-1234"),
    });
    sourceId = source.id;
  });

  it("never puts the credential in the DTO", async () => {
    const row = await getToolSource(db, ownerId, sourceId);
    const dto = toToolSourceDTO(row!);
    expect(dto).toMatchObject({
      hasAuthHeader: true,
      authHeaderName: "Authorization",
    });
    const json = JSON.stringify(dto);
    expect(json).not.toContain("secret-token");
    expect(json).not.toContain("Ciphertext");
  });

  it("stores listed tools with their classification, all switched off", async () => {
    const stored = await syncTools(db, ownerId, sourceId, await listedTools());
    expect(
      stored.map((t) => [t.name, t.kind, t.permission, t.drifted]),
    ).toEqual([
      ["create_note", "unknown", "off", false],
      ["lookup_note", "read", "off", false],
    ]);
  });

  it("keeps other owners out", async () => {
    expect(await getToolSource(db, otherOwner, sourceId)).toBeNull();
    expect(await listPersonaTools(db, otherOwner, personaId)).toEqual([]);
    expect(
      await updateToolSourceRow(db, otherOwner, sourceId, { name: "x" }),
    ).toBeNull();
    expect(await deleteToolSource(db, otherOwner, sourceId)).toBe(false);
    const [{ tool }] = await listPersonaTools(db, ownerId, personaId);
    expect(
      await setToolPermissionRow(db, otherOwner, tool.id, "approval"),
    ).toBeNull();
    expect(await getToolWithSource(db, otherOwner, tool.id)).toBeNull();
  });

  it("refuses `auto` for a non-read tool at the database level", async () => {
    const rows = await listPersonaTools(db, ownerId, personaId);
    const write = rows.find((r) => r.tool.name === "create_note")!.tool;
    await expect(
      setToolPermissionRow(db, ownerId, write.id, "auto"),
    ).rejects.toThrow();
  });

  it("flags a changed definition as drifted and keeps the reviewed one", async () => {
    const rows = await listPersonaTools(db, ownerId, personaId);
    const lookup = rows.find((r) => r.tool.name === "lookup_note")!.tool;
    await setToolPermissionRow(db, ownerId, lookup.id, "approval");

    const drifted = await listedTools(true);
    const after = await syncTools(db, ownerId, sourceId, drifted);
    const t = after.find((x) => x.name === "lookup_note")!;
    expect(t.drifted).toBe(true);
    expect(t.description).toBe(lookup.description);
    expect(t.permission).toBe("approval");

    const accepted = await acceptDrift(
      db,
      ownerId,
      t.id,
      drifted.find((d: { name: string }) => d.name === "lookup_note")!,
    );
    expect(accepted).toMatchObject({ drifted: false, kind: "read" });
    expect(accepted!.description).toMatch(/archive/);
    // The accepted definition is the new baseline: syncing again is not drift.
    const again = await syncTools(db, ownerId, sourceId, drifted);
    expect(again.find((x) => x.name === "lookup_note")!.drifted).toBe(false);
  });

  it("removes tools the server no longer lists", async () => {
    const onlyLookup = (await listedTools(true)).filter(
      (d: { name: string }) => d.name === "lookup_note",
    );
    const stored = await syncTools(db, ownerId, sourceId, onlyLookup);
    expect(stored.map((t) => t.name)).toEqual(["lookup_note"]);
  });

  it("deletes the source and its tools for the owner", async () => {
    expect(await deleteToolSource(db, ownerId, sourceId)).toBe(true);
    expect(await listPersonaTools(db, ownerId, personaId)).toEqual([]);
  });
});
