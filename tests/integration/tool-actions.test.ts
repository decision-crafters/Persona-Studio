import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { decryptSecret } from "@/lib/server/crypto";
import { createPersona } from "@/lib/server/repos/personas";
import { getToolSource } from "@/lib/server/repos/tools";
import {
  acceptToolDrift,
  addToolSource,
  listToolSourcesWithTools,
  removeToolSource,
  setToolPermission,
  testToolSource,
  updateToolSource,
} from "@/lib/server/tool-service";
import { startFakeMcpServer } from "../fake-mcp/server";
import { seedUser } from "./helpers";

/**
 * T081: tool source actions against the fake MCP server, with the R3 rules
 * (spec clarification 2026-11-03): read tools may be "needs approval" or "off";
 * automatic is refused; write/unknown tools stay off; credentials never come back.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
const SECRET = "Bearer s3cret-value-9876";

describe("tool source actions", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let ownerId: string;
  let personaId: string;
  let fake: Awaited<ReturnType<typeof startFakeMcpServer>>;
  let sourceId: string;
  const returned: unknown[] = [];
  const keep = <T>(r: T) => (returned.push(r), r);

  beforeAll(async () => {
    db = await getDb();
    ownerId = await seedUser();
    personaId = (await createPersona(db, ownerId, { name: "Wren" })).id;
    fake = await startFakeMcpServer({ requireAuth: SECRET });
  });
  afterAll(() => fake.close());

  it("adds a source with an encrypted header and never returns it", async () => {
    const r = keep(
      await addToolSource(db, ownerId, {
        personaId,
        name: "Fake notes",
        url: fake.url,
        transport: "http",
        authHeaderName: "Authorization",
        authHeaderValue: SECRET,
      }),
    );
    expect(r.ok).toBe(true);
    sourceId = (r as { data: { id: string } }).data.id;
    const row = await getToolSource(db, ownerId, sourceId);
    expect(row!.authHeaderCiphertext).toBeTruthy();
    expect(
      Buffer.from(row!.authHeaderCiphertext!).toString("utf8"),
    ).not.toContain("s3cret");
    expect(decryptSecret(Buffer.from(row!.authHeaderCiphertext!))).toBe(SECRET);
  });

  it("refuses unsafe URLs and half-given headers", async () => {
    const base = { personaId, name: "x", transport: "http" };
    for (const url of ["http://example.com/mcp", "ftp://example.com", "nope"])
      expect((await addToolSource(db, ownerId, { ...base, url })).ok).toBe(
        false,
      );
    expect(
      (
        await addToolSource(db, ownerId, {
          ...base,
          url: "https://example.com/mcp",
          authHeaderName: "Authorization",
        })
      ).ok,
    ).toBe(false);
    expect(
      (
        await addToolSource(db, ownerId, {
          ...base,
          url: "https://example.com/mcp",
          authHeaderName: "Host",
          authHeaderValue: "evil",
        })
      ).ok,
    ).toBe(false);
  });

  it("tests the connection and lists both tools, switched off", async () => {
    const r = keep(await testToolSource(db, ownerId, { id: sourceId }));
    expect(r).toMatchObject({ ok: true, data: { status: "connected" } });
    const tools = (
      r as {
        data: { tools: { name: string; kind: string; permission: string }[] };
      }
    ).data.tools;
    expect(tools.map((t) => [t.name, t.kind, t.permission])).toEqual([
      ["create_note", "unknown", "off"],
      ["lookup_note", "read", "off"],
    ]);
  });

  it("allows needs-approval or off, never automatic; write tools too once the 009 review passed (R11)", async () => {
    const [source] = await listToolSourcesWithTools(db, ownerId, personaId);
    const lookup = source.tools.find((t) => t.name === "lookup_note")!;
    const create = source.tools.find((t) => t.name === "create_note")!;

    const auto = keep(
      await setToolPermission(db, ownerId, {
        toolId: lookup.id,
        permission: "auto",
      }),
    );
    expect(auto).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    const write = keep(
      await setToolPermission(db, ownerId, {
        toolId: create.id,
        permission: "approval",
      }),
    );
    // R3 refused this; R11 allows it at needs-approval (never automatic).
    expect(write).toMatchObject({ ok: true, data: { permission: "approval" } });
    const writeAuto = keep(
      await setToolPermission(db, ownerId, {
        toolId: create.id,
        permission: "auto",
      }),
    );
    expect(writeAuto).toMatchObject({
      ok: false,
      error: { code: "invalid_input" },
    });
    keep(
      await setToolPermission(db, ownerId, {
        toolId: create.id,
        permission: "off",
      }),
    );
    const approval = keep(
      await setToolPermission(db, ownerId, {
        toolId: lookup.id,
        permission: "approval",
      }),
    );
    expect(approval).toMatchObject({
      ok: true,
      data: { permission: "approval" },
    });
  });

  it("flags drift, refuses to enable a drifted tool, and accepts the change", async () => {
    fake.options.driftLookup = true;
    const r = keep(await testToolSource(db, ownerId, { id: sourceId }));
    expect(r).toMatchObject({ ok: true, data: { status: "drifted" } });
    const [source] = await listToolSourcesWithTools(db, ownerId, personaId);
    const lookup = source.tools.find((t) => t.name === "lookup_note")!;
    expect(lookup.drifted).toBe(true);
    expect(source.status).toBe("drifted");

    await setToolPermission(db, ownerId, {
      toolId: lookup.id,
      permission: "off",
    });
    const enable = await setToolPermission(db, ownerId, {
      toolId: lookup.id,
      permission: "approval",
    });
    expect(enable).toMatchObject({
      ok: false,
      error: { code: "invalid_input" },
    });

    const accepted = keep(
      await acceptToolDrift(db, ownerId, { toolId: lookup.id }),
    );
    expect(accepted).toMatchObject({
      ok: true,
      data: { tool: { drifted: false } },
    });
    const [after] = await listToolSourcesWithTools(db, ownerId, personaId);
    expect(after.status).toBe("connected");
    fake.options.driftLookup = false;
  });

  it("reports an unreachable source without leaking the credential", async () => {
    keep(
      await updateToolSource(db, ownerId, {
        id: sourceId,
        patch: { authHeaderValue: "Bearer wrong-but-secret" },
      }),
    );
    const [untested] = await listToolSourcesWithTools(db, ownerId, personaId);
    expect(untested.status).toBe("untested");
    const r = keep(await testToolSource(db, ownerId, { id: sourceId }));
    expect(r).toMatchObject({ ok: true, data: { status: "error" } });
    expect(JSON.stringify(r)).not.toContain("wrong-but-secret");
  });

  it("clears the stored secret when asked", async () => {
    await updateToolSource(db, ownerId, {
      id: sourceId,
      patch: { authHeaderValue: null },
    });
    const [source] = keep(
      await listToolSourcesWithTools(db, ownerId, personaId),
    );
    expect(source).toMatchObject({ hasAuthHeader: false });
    expect(source).not.toHaveProperty("authHeaderName");
  });

  it("keeps other owners out", async () => {
    const stranger = await seedUser("Stranger");
    expect(await testToolSource(db, stranger, { id: sourceId })).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    expect(
      await removeToolSource(db, stranger, { id: sourceId }),
    ).toMatchObject({
      ok: false,
    });
    expect(await listToolSourcesWithTools(db, stranger, personaId)).toEqual([]);
    expect(
      await addToolSource(db, stranger, {
        personaId,
        name: "x",
        url: "https://93.184.215.14/mcp",
        transport: "http",
      }),
    ).toMatchObject({ ok: false, error: { code: "not_found" } });
  });

  it("never returned a credential from any action", () => {
    const all = JSON.stringify(returned);
    expect(all).not.toContain("s3cret");
    expect(all).not.toContain("wrong-but-secret");
    expect(all).not.toMatch(/ciphertext/i);
  });

  it("removes the source", async () => {
    expect(await removeToolSource(db, ownerId, { id: sourceId })).toMatchObject(
      {
        ok: true,
      },
    );
    expect(await listToolSourcesWithTools(db, ownerId, personaId)).toEqual([]);
  });
});
