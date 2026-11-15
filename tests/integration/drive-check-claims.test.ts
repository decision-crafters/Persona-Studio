import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  driveCheckSettings,
  driveChecks,
  rateLimitCounters,
} from "@/lib/server/db/schema";
import {
  getCheckSettings,
  insertCheck,
  listChecks,
  upsertCheckSettings,
} from "@/lib/server/repos/drive";
import { addDriveFiles } from "@/lib/server/drive/selections";
import {
  DRIVE_CHECKS_PER_TICK,
  runDriveCheck,
  runDueDriveChecks,
} from "@/lib/server/drive/check";
import { checkDriveNow, setDriveAutoCheck } from "@/lib/server/drive/status";
import { connectFakeDrive } from "./drive-helpers";

/**
 * 006 T028 (US2, FR-007, contracts/check-engine.md): who checks when. The tick claims at
 * most two due personas with a lease; a held lease refuses Check now; an expired lease is
 * reclaimed and its check marked interrupted; a check stops at its time budget; the next
 * check is due 24 h after a complete one and 30 min after anything else.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");

const HOUR = 60 * 60_000;

describe("Drive check claims and scheduling", () => {
  let ctx: Awaited<ReturnType<typeof connectFakeDrive>>;
  beforeAll(async () => {
    ctx = await connectFakeDrive();
    const r = await addDriveFiles(ctx.db, ctx.ownerId, {
      personaId: ctx.personaId,
      toolSourceId: ctx.toolSourceId,
      fileIds: ["docLighthouseLog01"],
    });
    if (!r.ok) throw new Error(r.error.message);
  });
  afterAll(() => ctx.fake.close());

  it("creates the persona's settings with its first Drive source", async () => {
    const s = await getCheckSettings(ctx.db, ctx.ownerId, ctx.personaId);
    expect(s).toMatchObject({ autoCheck: true });
    expect(s!.nextCheckAt).toBeInstanceOf(Date);
  });

  it("the tick runs at most DRIVE_CHECKS_PER_TICK due personas", async () => {
    const others = await Promise.all([
      connectFakeDrive({ personaName: "Two" }),
      connectFakeDrive({ personaName: "Three" }),
    ]);
    try {
      for (const o of others) {
        const r = await addDriveFiles(o.db, o.ownerId, {
          personaId: o.personaId,
          toolSourceId: o.toolSourceId,
          fileIds: ["txtOrchardNotes01"],
        });
        if (!r.ok) throw new Error(r.error.message);
      }
      // A new persona's first automatic check is due 24 h after its first Drive file.
      const now = new Date(Date.now() + 25 * HOUR);
      const ran = await runDueDriveChecks(ctx.db, { now: () => now });
      expect(DRIVE_CHECKS_PER_TICK).toBe(2);
      expect(ran).toBe(2);
      const again = await runDueDriveChecks(ctx.db, { now: () => now });
      expect(again).toBeGreaterThanOrEqual(1);
    } finally {
      await Promise.all(others.map((o) => o.fake.close()));
    }
  });

  it("schedules the next check 24 h after complete and 30 min after partial", async () => {
    const t0 = new Date("2026-12-01T10:00:00.000Z");
    const r = await runDriveCheck(
      ctx.db,
      ctx.ownerId,
      ctx.personaId,
      "manual",
      {
        now: () => t0,
      },
    );
    expect(r.outcome).toBe("complete");
    let s = await getCheckSettings(ctx.db, ctx.ownerId, ctx.personaId);
    expect(s!.nextCheckAt!.getTime()).toBe(t0.getTime() + 24 * HOUR);
    expect(s!.leaseUntil).toBeNull();

    ctx.fake.drive!.fail = "rate_limited";
    try {
      const p = await runDriveCheck(
        ctx.db,
        ctx.ownerId,
        ctx.personaId,
        "manual",
        {
          now: () => t0,
        },
      );
      expect(p.outcome).toBe("partial");
    } finally {
      ctx.fake.drive!.fail = null;
    }
    s = await getCheckSettings(ctx.db, ctx.ownerId, ctx.personaId);
    expect(s!.nextCheckAt!.getTime()).toBe(t0.getTime() + 30 * 60_000);
  });

  it("stops at the time budget as partial", async () => {
    const r = await runDriveCheck(
      ctx.db,
      ctx.ownerId,
      ctx.personaId,
      "manual",
      {
        budgetMs: 0,
      },
    );
    expect(r).toMatchObject({ outcome: "partial", changed: 0, removed: 0 });
    expect(r.reason).toMatch(/time/i);
  });

  it("refuses a second check while one holds the lease", async () => {
    const now = new Date();
    await upsertCheckSettings(ctx.db, ctx.ownerId, ctx.personaId, {
      leaseUntil: new Date(now.getTime() + 4 * 60_000),
    });
    const r = await checkDriveNow(ctx.db, ctx.ownerId, {
      personaId: ctx.personaId,
    });
    expect(!r.ok && r.error.code).toBe("conflict");
  });

  it("reclaims an expired lease and marks the stranded check interrupted", async () => {
    const stranded = await insertCheck(
      ctx.db,
      ctx.ownerId,
      ctx.personaId,
      "scheduled",
    );
    await upsertCheckSettings(ctx.db, ctx.ownerId, ctx.personaId, {
      leaseUntil: new Date(Date.now() - 1000),
    });
    const r = await runDriveCheck(ctx.db, ctx.ownerId, ctx.personaId, "manual");
    expect(r.outcome).toBe("complete");
    const [row] = await ctx.db
      .select()
      .from(driveChecks)
      .where(eq(driveChecks.id, stranded.id));
    expect(row).toMatchObject({ outcome: "failed", reason: "Interrupted" });
  });

  it("Check now runs a manual check and is charged to drive_check", async () => {
    const counted = async () =>
      (
        await ctx.db
          .select()
          .from(rateLimitCounters)
          .where(
            and(
              eq(rateLimitCounters.ownerId, ctx.ownerId),
              eq(rateLimitCounters.action, "drive_check"),
            ),
          )
      ).reduce((n, row) => n + row.count, 0);
    const before = await counted();
    const r = await checkDriveNow(ctx.db, ctx.ownerId, {
      personaId: ctx.personaId,
    });
    expect(r.ok && r.data.outcome).toBe("complete");
    expect((await counted()) - before).toBe(1);
    expect(
      (await listChecks(ctx.db, ctx.ownerId, ctx.personaId))[0].trigger,
    ).toBe("manual");
  });

  it("turning automatic checks off clears the next check; on sets it now", async () => {
    const off = await setDriveAutoCheck(ctx.db, ctx.ownerId, {
      personaId: ctx.personaId,
      enabled: false,
    });
    expect(off.ok && off.data).toEqual({ enabled: false });
    const [row] = await ctx.db
      .select()
      .from(driveCheckSettings)
      .where(eq(driveCheckSettings.personaId, ctx.personaId));
    expect(row).toMatchObject({ autoCheck: false, nextCheckAt: null });
    // An off persona is never claimed by the tick.
    const far = new Date(Date.now() + 100 * HOUR);
    await runDueDriveChecks(ctx.db, { now: () => far });
    const latest = (await listChecks(ctx.db, ctx.ownerId, ctx.personaId))[0];
    expect(latest.trigger).toBe("manual");

    const on = await setDriveAutoCheck(ctx.db, ctx.ownerId, {
      personaId: ctx.personaId,
      enabled: true,
    });
    expect(on.ok && on.data.enabled).toBe(true);
    expect(on.ok && on.data.nextCheckAt).toBeDefined();
  });
});
