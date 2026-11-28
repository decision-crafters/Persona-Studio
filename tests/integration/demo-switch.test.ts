import { afterEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/server/db/client";
import { deployment, workspaceSettings } from "@/lib/server/db/schema";
import { isDemoEnabled } from "@/lib/server/demo/switch";
import { setDemoEnabled, setRoomsEnabled } from "@/lib/server/settings-service";
import { seedUser } from "./helpers";

/**
 * 016 T006 (FR-013, research R8, threat row DM8): the owner's switch for the public demo.
 * Off by default, read on every request (no cache), and kept apart from the other switches.
 * Until the threat rows close (PR4), it can't be turned on in Vercel production (FR-017).
 */
afterEach(() => vi.unstubAllEnvs());

describe("the demo switch", () => {
  it("is off with no owner, and off by default once there is one", async () => {
    const db = await getDb();
    expect(await isDemoEnabled(db)).toBe(false);
    const owner = await seedUser();
    await db.insert(deployment).values({ id: "singleton", ownerId: owner });
    expect(await isDemoEnabled(db)).toBe(false);
    // Another switch being on doesn't turn the demo on.
    await setRoomsEnabled(db, owner, { enabled: true });
    expect(await isDemoEnabled(db)).toBe(false);
  });

  it("turns on and off for the owner, effective on the next read", async () => {
    const db = await getDb();
    const [{ ownerId }] = await db.select().from(deployment);
    const on = await setDemoEnabled(db, ownerId!, { enabled: true });
    expect(on).toEqual({ ok: true, data: { demo: true } });
    expect(await isDemoEnabled(db)).toBe(true);
    // The rooms switch is kept.
    const [row] = await db.select().from(workspaceSettings);
    expect(row.features).toMatchObject({ rooms: true, demo: true });
    expect(await setDemoEnabled(db, ownerId!, { enabled: false })).toEqual({
      ok: true,
      data: { demo: false },
    });
    expect(await isDemoEnabled(db)).toBe(false);
  });

  it("only reads the deployment owner's setting", async () => {
    const db = await getDb();
    const other = await seedUser("Not the owner");
    await setDemoEnabled(db, other, { enabled: true });
    expect(await isDemoEnabled(db)).toBe(false);
  });

  it("refuses invalid input", async () => {
    const db = await getDb();
    const [{ ownerId }] = await db.select().from(deployment);
    const r = await setDemoEnabled(db, ownerId!, { enabled: "yes" });
    expect(r).toMatchObject({ ok: false, error: { code: "invalid_input" } });
  });

  it("can't be turned on in Vercel production until the threat rows close, but can be turned off", async () => {
    const db = await getDb();
    const [{ ownerId }] = await db.select().from(deployment);
    vi.stubEnv("VERCEL_ENV", "production");
    const r = await setDemoEnabled(db, ownerId!, { enabled: true });
    expect(r).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await isDemoEnabled(db)).toBe(false);
    expect(
      await setDemoEnabled(db, ownerId!, { enabled: false }),
    ).toMatchObject({
      ok: true,
    });
  });
});
