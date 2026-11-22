import "server-only";
import { createHmac } from "node:crypto";
import type { Db } from "../db/client";
import { decryptSecret } from "../crypto";
import { logWarn } from "../log";
import { checkToolSourceUrl } from "../mcp/client";
import { appOrigin } from "../mcp/oauth/app-origin";
import { pinnedFetch, type PinnedFetch } from "../net/pinned-fetch";
import { getPersona } from "../repos/personas";
import { getRoomRow } from "../repos/rooms";
import {
  claimDeliveryRetry,
  getRunById,
  getSchedule,
  listPendingDeliveries,
  setDeliveryState,
  type RunRow,
  type ScheduleRow,
} from "../repos/schedules";
import type { Resolver } from "../ssrf";

/**
 * Webhook delivery of run results (012 FR-032 to FR-035; contracts
 * awareness-and-delivery.md; threat-model SR11).
 *
 * - One POST per chosen event: `completed`, `needs_you` (waiting for an approval) or
 *   `failed`. The body has names, status, reason, deadline and a link, plus the reply's
 *   first 500 characters only when the schedule asks for a summary. Never passages, tool
 *   results or memories.
 * - Signed: `X-Persona-Studio-Signature: t={unix},v1={hex HMAC-SHA256(secret, "t.body")}`.
 * - Sent like a tool request (009 O1–O7): https on a public address only (loopback http
 *   only in development and tests), pinned to the checked addresses, no redirects, 8 s.
 * - A 2xx is "sent". Anything else is retried by the next 3 ticks, then "failed". Delivery
 *   never changes the run's status, and its address is never logged (only its host).
 */
export const DELIVERY_EVENTS = ["completed", "needs_you", "failed"] as const;
export type DeliveryEvent = (typeof DELIVERY_EVENTS)[number];
export const MAX_DELIVERY_RETRIES = 3;
const TIMEOUT_MS = 8_000;
const SUMMARY_CHARS = 500;

type Env = Record<string, string | undefined>;
export type SendOptions = {
  env?: Env;
  resolve?: Resolver;
  pinnedFetchImpl?: PinnedFetch;
  now?: () => Date;
};

export function eventFor(status: RunRow["status"]): DeliveryEvent | null {
  if (status === "completed") return "completed";
  if (status === "awaiting_approval") return "needs_you";
  if (status === "failed") return "failed";
  return null;
}

export function signatureHeader(secret: string, body: string, at: Date) {
  const t = Math.floor(at.getTime() / 1000);
  const v1 = createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
  return `t=${t},v1=${v1}`;
}

/** The webhook's address and secret, or null when the schedule has none. */
export function webhookOf(schedule: ScheduleRow) {
  if (!schedule.deliveryUrlCiphertext || !schedule.deliverySecretCiphertext)
    return null;
  return {
    url: decryptSecret(schedule.deliveryUrlCiphertext),
    secret: decryptSecret(schedule.deliverySecretCiphertext),
    events: schedule.deliveryEvents as DeliveryEvent[],
    content: schedule.deliveryContent,
  };
}

/** POSTs a signed body. True only for a 2xx; a redirect is a failure, never followed. */
export async function postWebhook(
  url: string,
  secret: string,
  body: string,
  opts: SendOptions = {},
): Promise<boolean> {
  let host = "invalid";
  try {
    const checked = await checkToolSourceUrl(url, {
      env: opts.env,
      resolve: opts.resolve,
    });
    host = checked.url.host;
    const res = await (opts.pinnedFetchImpl ?? pinnedFetch)(
      checked.url,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "user-agent": "PersonaStudio-Webhook/1",
          "x-persona-studio-signature": signatureHeader(
            secret,
            body,
            (opts.now ?? (() => new Date()))(),
          ),
        },
        body,
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
      checked.addresses,
    );
    await res.body?.cancel().catch(() => {});
    return res.status >= 200 && res.status < 300;
  } catch (e) {
    logWarn(
      "schedules.delivery",
      `Webhook delivery failed: ${e instanceof Error ? e.name : "error"}`,
      { host },
    );
    return false;
  }
}

function runUrl(run: RunRow): string | null {
  try {
    // 003 US4: a room run links to its room.
    if (run.roomId) return `${appOrigin()}/rooms/${run.roomId}`;
    if (!run.conversationId) return null;
    return `${appOrigin()}/personas/${run.personaId}/chat/${run.conversationId}`;
  } catch {
    return null;
  }
}

const PHRASE: Record<DeliveryEvent, string> = {
  completed: "completed",
  needs_you: "needs you",
  failed: "failed",
};

export function deliveryBody(input: {
  event: DeliveryEvent;
  personaName: string;
  scheduleName: string;
  run: RunRow;
  content: "link" | "summary";
  at: Date;
}): string {
  const url = runUrl(input.run);
  return JSON.stringify({
    event: input.event,
    persona: input.personaName,
    schedule: input.scheduleName,
    status: input.run.status,
    reason: input.run.reason,
    deadline: input.run.approvalDeadline?.toISOString() ?? null,
    runUrl: url,
    at: input.at.toISOString(),
    ...(input.content === "summary"
      ? { summary: (input.run.summary ?? "").slice(0, SUMMARY_CHARS) }
      : {}),
    text: `${input.personaName} · ${input.scheduleName} ${PHRASE[input.event]}${url ? `: ${url}` : ""}`,
  });
}

/** What to send for this run now, or null when its schedule doesn't want it. */
async function prepare(db: Db, run: RunRow, at: Date) {
  const event = eventFor(run.status);
  if (!event || !run.scheduleId) return null;
  const schedule = await getSchedule(db, run.ownerId, run.scheduleId);
  const hook = schedule && webhookOf(schedule);
  if (!schedule || !hook || !hook.events.includes(event)) return null;
  // 003 US4: a room run is named by its room (the body's `persona` field keeps its name).
  const name = run.roomId
    ? ((await getRoomRow(db, run.ownerId, run.roomId))?.name ?? "Room")
    : run.personaId
      ? ((await getPersona(db, run.ownerId, run.personaId))?.name ?? "Persona")
      : null;
  if (!name) return null;
  return {
    hook,
    body: deliveryBody({
      event,
      personaName: name,
      scheduleName: schedule.name,
      run,
      content: hook.content,
      at,
    }),
  };
}

/**
 * Sends the event for a run's new status, if its schedule wants it. Called after each
 * state change; a failure is left for the tick to retry. Never throws.
 */
export async function deliverRunEvent(
  db: Db,
  runId: string,
  opts: SendOptions = {},
): Promise<void> {
  try {
    const run = await getRunById(db, runId);
    if (!run) return;
    const at = (opts.now ?? (() => new Date()))();
    const prepared = await prepare(db, run, at);
    if (!prepared) return;
    const sent = await postWebhook(
      prepared.hook.url,
      prepared.hook.secret,
      prepared.body,
      opts,
    );
    await setDeliveryState(db, run.ownerId, run.id, {
      status: sent ? "sent" : "pending",
      attempts: 0,
    });
  } catch (e) {
    logWarn(
      "schedules.delivery",
      `Delivery skipped: ${e instanceof Error ? e.name : "error"}`,
      { runId },
    );
  }
}

/**
 * Tick step: retries pending deliveries. Each retry is claimed by bumping the attempt
 * count first, so overlapping ticks don't send the same retry twice.
 */
export async function retryDeliveries(
  db: Db,
  now: Date,
  opts: SendOptions = {},
): Promise<number> {
  let retried = 0;
  for (const run of await listPendingDeliveries(db, 20)) {
    const claimed = await claimDeliveryRetry(db, run.id, run.deliveryAttempts);
    if (!claimed) continue;
    retried++;
    const prepared = await prepare(db, claimed, now).catch(() => null);
    if (!prepared) {
      await setDeliveryState(db, run.ownerId, run.id, {
        status: "failed",
        attempts: claimed.deliveryAttempts,
      });
      continue;
    }
    const sent = await postWebhook(
      prepared.hook.url,
      prepared.hook.secret,
      prepared.body,
      { ...opts, now: () => now },
    );
    await setDeliveryState(db, run.ownerId, run.id, {
      status: sent
        ? "sent"
        : claimed.deliveryAttempts >= MAX_DELIVERY_RETRIES
          ? "failed"
          : "pending",
      attempts: claimed.deliveryAttempts,
    });
  }
  return retried;
}
