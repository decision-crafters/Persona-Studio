import "server-only";
import { z } from "zod";
import type { Db } from "../db/client";
import { fail, ok, type ActionResult } from "../actions/result";
import { consumeRateLimit, rateLimitMessage } from "../rate-limit";
import { getPersona } from "../repos/personas";
import {
  getCheckSettings,
  getDriveFile,
  listChecks,
  listDriveFiles,
  listPending,
  updateDriveFile,
  upsertCheckSettings,
} from "../repos/drive";
import type {
  DriveCheckDTO,
  DriveRemovedDTO,
  DriveStatusDTO,
} from "@/lib/drive/types";
import { runDriveCheck } from "./check";

/**
 * 006 US2 actions' core (contracts/server-actions.md › Checks): Check now, the automatic
 * check switch, the persona's Drive status, and dismissing a removed row.
 */
const personaInput = z.object({ personaId: z.string().min(1) });

/** Creates the persona's check settings when it gets its first Drive source. */
export async function ensureCheckSettings(
  db: Db,
  ownerId: string,
  personaId: string,
) {
  if (await getCheckSettings(db, ownerId, personaId)) return;
  await upsertCheckSettings(db, ownerId, personaId, {
    autoCheck: true,
    nextCheckAt: new Date(Date.now() + 24 * 60 * 60_000),
  });
}

export async function checkDriveNow(
  db: Db,
  ownerId: string,
  raw: unknown,
): Promise<
  ActionResult<{ checkId: string; outcome: DriveCheckDTO["outcome"] }>
> {
  const p = personaInput.safeParse(raw);
  if (!p.success) return fail("invalid_input", "Invalid input", p.error.issues);
  if (!(await getPersona(db, ownerId, p.data.personaId)))
    return fail("not_found", "Persona not found");
  await ensureCheckSettings(db, ownerId, p.data.personaId);
  const limited = await consumeRateLimit(db, ownerId, "drive_check");
  if (!limited.ok)
    return fail(
      "rate_limited",
      rateLimitMessage("drive_check", limited.retryAfterSeconds),
    );
  const r = await runDriveCheck(db, ownerId, p.data.personaId, "manual");
  if (r.outcome === "conflict")
    return fail(
      "conflict",
      "A Drive check is already running for this persona.",
    );
  return ok({ checkId: r.checkId, outcome: r.outcome });
}

export async function setDriveAutoCheck(
  db: Db,
  ownerId: string,
  raw: unknown,
): Promise<ActionResult<{ enabled: boolean; nextCheckAt?: string }>> {
  const p = personaInput.extend({ enabled: z.boolean() }).safeParse(raw);
  if (!p.success) return fail("invalid_input", "Invalid input", p.error.issues);
  if (!(await getPersona(db, ownerId, p.data.personaId)))
    return fail("not_found", "Persona not found");
  const nextCheckAt = p.data.enabled ? new Date() : null;
  await upsertCheckSettings(db, ownerId, p.data.personaId, {
    autoCheck: p.data.enabled,
    nextCheckAt,
  });
  return ok(
    nextCheckAt
      ? { enabled: true, nextCheckAt: nextCheckAt.toISOString() }
      : { enabled: false },
  );
}

const toCheckDTO = (
  c: Awaited<ReturnType<typeof listChecks>>[number],
): DriveCheckDTO => ({
  id: c.id,
  trigger: c.trigger,
  outcome: c.outcome,
  startedAt: c.startedAt.toISOString(),
  ...(c.finishedAt ? { finishedAt: c.finishedAt.toISOString() } : {}),
  changed: c.changed,
  removed: c.removed,
  addedPending: c.addedPending,
  skipped: c.skipped,
  ...(c.reason ? { reason: c.reason } : {}),
});

export async function getDriveStatus(
  db: Db,
  ownerId: string,
  raw: unknown,
): Promise<ActionResult<DriveStatusDTO>> {
  const p = personaInput.safeParse(raw);
  if (!p.success) return fail("invalid_input", "Invalid input", p.error.issues);
  if (!(await getPersona(db, ownerId, p.data.personaId)))
    return fail("not_found", "Persona not found");
  const [settings, checks, pending, files] = await Promise.all([
    getCheckSettings(db, ownerId, p.data.personaId),
    listChecks(db, ownerId, p.data.personaId, 5),
    listPending(db, ownerId, p.data.personaId),
    listDriveFiles(db, ownerId, p.data.personaId),
  ]);
  const last = checks[0];
  const removed: DriveRemovedDTO[] = files
    .filter((f) => f.removedReason && !f.removedDismissed)
    .map((f) => ({
      sourceId: f.sourceId,
      title: f.title,
      reason: f.removedReason as DriveRemovedDTO["reason"],
      removedAt: (f.lastCheckedAt ?? new Date()).toISOString(),
    }));
  return ok({
    autoCheck: settings?.autoCheck ?? true,
    ...(settings?.nextCheckAt
      ? { nextCheckAt: settings.nextCheckAt.toISOString() }
      : {}),
    lastChecks: checks.map(toCheckDTO),
    ...(last?.outcome === "paused" && last.reason
      ? { pausedReason: last.reason }
      : {}),
    pendingCount: pending.length,
    removed,
  });
}

export async function dismissRemovedDriveSource(
  db: Db,
  ownerId: string,
  raw: unknown,
): Promise<ActionResult<{ sourceId: string }>> {
  const p = z.object({ sourceId: z.string().min(1) }).safeParse(raw);
  if (!p.success) return fail("invalid_input", "Invalid input", p.error.issues);
  const file = await getDriveFile(db, ownerId, p.data.sourceId);
  if (!file || !file.removedReason) return fail("not_found", "Not found");
  await updateDriveFile(db, ownerId, file.sourceId, { removedDismissed: true });
  return ok({ sourceId: file.sourceId });
}
