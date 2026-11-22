import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { LanguageModel } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { eq } from "drizzle-orm";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { getDb } from "@/lib/server/db/client";
import {
  personaSchedules,
  roomRuns,
  scheduledRuns,
} from "@/lib/server/db/schema";
import { createMockChatModel } from "@/lib/server/ai/mock-model";
import { decryptSecret, encryptSecret } from "@/lib/server/crypto";
import { logError } from "@/lib/server/log";
import { appOrigin } from "@/lib/server/mcp/oauth/app-origin";
import { createPersona } from "@/lib/server/repos/personas";
import { endRun } from "@/lib/server/rooms/runs/steps";
import { setupRoom } from "./rooms-helpers";
import { claimOccurrence, type RunRow } from "@/lib/server/repos/schedules";
import { postWebhook } from "@/lib/server/schedules/delivery";
import { executeScheduledRun } from "@/lib/server/schedules/run";
import {
  createSchedule,
  listSchedules,
  removeScheduleWebhook,
  setScheduleWebhook,
  testScheduleWebhook,
  type ScheduleDTO,
} from "@/lib/server/schedules/service";
import { runTick } from "@/lib/server/schedules/tick";
import { rotateSecrets } from "@/lib/server/secrets-rotate";
import {
  addToolSource,
  listToolSourcesWithTools,
  setToolPermission,
  testToolSource,
} from "@/lib/server/tool-service";
import { startFakeMcpServer } from "../fake-mcp/server";
import { seedUser } from "./helpers";

/**
 * 012 PR7 (T072, T073; FR-032 to FR-035, SC-009; threat-model SR11): an optional signed
 * webhook per schedule. One message per chosen event, names, status and a link only (a
 * reply excerpt only when asked), signed with a timestamp, retried on the next 3 ticks, and
 * never changing the run. The address and secret are stored encrypted and never shown,
 * logged or exported. The receiver is on loopback, which tests allow and production refuses.
 */
process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.EMBEDDING_MODEL = "none";

type Db = Awaited<ReturnType<typeof getDb>>;
const NOW = new Date("2026-11-12T08:00:00.000Z");
const ASK = 'What does the note titled "Harbor schedule" say?';

type Received = { headers: Record<string, string>; body: string };

async function startReceiver() {
  const received: Received[] = [];
  const state = { status: 200, location: "" };
  const server: Server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      received.push({
        headers: Object.fromEntries(
          Object.entries(req.headers).map(([k, v]) => [k, String(v)]),
        ),
        body,
      });
      res.writeHead(
        state.status,
        state.location ? { location: state.location } : {},
      );
      res.end("ok");
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as AddressInfo).port;
  return {
    // The path stands in for a secret webhook path (like a Slack hook's).
    url: `http://127.0.0.1:${port}/hooks/T0SECRET/B0SECRET/xyzSECRETpath`,
    received,
    state,
    close: () => new Promise<void>((r) => server.close(() => r())),
  };
}

const verify = (secret: string, r: Received) => {
  const m = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(
    r.headers["x-persona-studio-signature"] ?? "",
  );
  if (!m) return false;
  const expected = createHmac("sha256", secret)
    .update(`${m[1]}.${r.body}`)
    .digest("hex");
  return expected === m[2];
};

const failingModel = () =>
  new MockLanguageModelV4({
    provider: "mock",
    modelId: "broken",
    doStream: async () => {
      throw new Error("provider down");
    },
  });

describe("webhook delivery (US7, SR11)", () => {
  let db: Db;
  let ownerId: string;
  let personaId: string;
  let receiver: Awaited<ReturnType<typeof startReceiver>>;

  beforeEach(async () => {
    db = await getDb();
    ownerId = await seedUser();
    personaId = (await createPersona(db, ownerId, { name: "Pip" })).id;
    receiver = await startReceiver();
  });
  afterEach(() => receiver.close());

  async function schedule(
    webhook: {
      events?: string[];
      content?: "link" | "summary";
    } = {},
    instructions = "Summarise the day.",
  ) {
    const created = await createSchedule(
      db,
      ownerId,
      {
        personaId,
        name: `Morning briefing ${randomUUID().slice(0, 4)}`,
        instructions,
        cadence: { kind: "daily", at: "08:00" },
        timeZone: "Europe/London",
      },
      { now: () => NOW },
    );
    if (!created.ok) throw new Error(created.error.message);
    const set = await setScheduleWebhook(db, ownerId, {
      id: created.data.id,
      url: receiver.url,
      events: webhook.events ?? ["completed", "needs_you", "failed"],
      content: webhook.content ?? "link",
    });
    if (!set.ok) throw new Error(set.error.message);
    return { schedule: set.data.schedule, secret: set.data.signingSecret };
  }

  async function run(
    s: ScheduleDTO,
    model: LanguageModel = createMockChatModel(),
  ) {
    const claimed = await claimOccurrence(db, ownerId, {
      scheduleId: s.id,
      scheduleName: s.name,
      personaId,
      occurrence: `manual:${randomUUID()}`,
      scheduledFor: NOW,
    });
    const outcome = await executeScheduledRun(db, claimed!.id, {
      model,
      now: () => NOW,
    });
    return { outcome, row: await runRow(claimed!.id) };
  }

  async function runRow(id: string): Promise<RunRow> {
    const [row] = await db
      .select()
      .from(scheduledRuns)
      .where(eq(scheduledRuns.id, id));
    return row;
  }

  const bodies = () =>
    receiver.received.map((r) => JSON.parse(r.body) as Record<string, unknown>);

  it("posts one signed message when a run completes, with a link and no content", async () => {
    const { schedule: s, secret } = await schedule();
    expect(s.webhook).toEqual({
      host: new URL(receiver.url).host,
      events: ["completed", "needs_you", "failed"],
      content: "link",
    });
    const { outcome, row } = await run(s);
    expect(outcome).toBe("completed");
    expect(receiver.received).toHaveLength(1);
    const [r] = receiver.received;
    expect(verify(secret, r)).toBe(true);
    expect(verify("not-the-secret", r)).toBe(false);
    expect(r.headers["content-type"]).toMatch(/application\/json/);
    expect(r.headers["user-agent"]).toBe("PersonaStudio-Webhook/1");
    const body = bodies()[0];
    expect(Object.keys(body).sort()).toEqual(
      [
        "at",
        "deadline",
        "event",
        "persona",
        "reason",
        "runUrl",
        "schedule",
        "status",
        "text",
      ].sort(),
    );
    expect(body).toMatchObject({
      event: "completed",
      persona: "Pip",
      schedule: s.name,
      status: "completed",
      reason: null,
      deadline: null,
      runUrl: `${appOrigin()}/personas/${personaId}/chat/${row.conversationId}`,
    });
    expect(body.text).toBe(
      `Pip · ${s.name} completed: ${appOrigin()}/personas/${personaId}/chat/${row.conversationId}`,
    );
    expect(row.deliveryStatus).toBe("sent");
    expect(row.status).toBe("completed");
  });

  it("a room run delivers as a persona run does, named by its room with a room link (003 T030)", async () => {
    const room = await setupRoom(["Keeper", "Gardener"], { db, ownerId });
    const created = await createSchedule(
      db,
      ownerId,
      {
        roomId: room.roomId,
        name: "Room briefing",
        instructions: "Agree on today's priorities",
        cadence: { kind: "daily", at: "08:00" },
        timeZone: "Europe/London",
      },
      { now: () => NOW },
    );
    if (!created.ok) throw new Error(created.error.message);
    const set = await setScheduleWebhook(db, ownerId, {
      id: created.data.id,
      url: receiver.url,
      events: ["completed", "needs_you", "failed"],
      content: "link",
    });
    if (!set.ok) throw new Error(set.error.message);
    const claimed = await claimOccurrence(db, ownerId, {
      scheduleId: created.data.id,
      scheduleName: created.data.name,
      personaId: null,
      roomId: room.roomId,
      occurrence: `manual:${randomUUID()}`,
      scheduledFor: NOW,
    });
    await executeScheduledRun(db, claimed!.id, {
      now: () => NOW,
      startRoomWorkflow: async (id) => ({ runId: `wrun-${id}` }),
    });
    expect(receiver.received).toHaveLength(0);
    const [linked] = await db
      .select()
      .from(roomRuns)
      .where(eq(roomRuns.scheduledRunId, claimed!.id));
    await endRun(linked.runId, "round_limit");
    expect(receiver.received).toHaveLength(1);
    expect(verify(set.data.signingSecret, receiver.received[0])).toBe(true);
    expect(bodies()[0]).toMatchObject({
      event: "completed",
      persona: "Test room",
      schedule: "Room briefing",
      status: "completed",
      runUrl: `${appOrigin()}/rooms/${room.roomId}`,
      text: `Test room · Room briefing completed: ${appOrigin()}/rooms/${room.roomId}`,
    });
  });

  it("adds the reply's first 500 characters only when content is summary", async () => {
    const { schedule: s } = await schedule({ content: "summary" });
    const { row } = await run(s);
    const body = bodies()[0];
    expect(typeof body.summary).toBe("string");
    expect((body.summary as string).length).toBeLessThanOrEqual(500);
    expect(body.summary).toBe((row.summary ?? "").slice(0, 500));
  });

  it("posts needs_you with the deadline when a run waits for an approval", async () => {
    const fake = await startFakeMcpServer();
    try {
      const added = await addToolSource(db, ownerId, {
        personaId,
        name: "Fake notes",
        url: fake.url,
        transport: "http",
      });
      if (!added.ok) throw new Error(added.error.message);
      await testToolSource(db, ownerId, { id: added.data.id });
      const [src] = await listToolSourcesWithTools(db, ownerId, personaId);
      await setToolPermission(db, ownerId, {
        toolId: src.tools.find((t) => t.name === "lookup_note")!.id,
        permission: "approval",
      });
      const { schedule: s } = await schedule({}, ASK);
      const { outcome, row } = await run(s);
      expect(outcome).toBe("awaiting_approval");
      expect(bodies()).toHaveLength(1);
      expect(bodies()[0]).toMatchObject({
        event: "needs_you",
        status: "awaiting_approval",
        deadline: row.approvalDeadline!.toISOString(),
      });
      expect(bodies()[0].text).toContain("needs you");
    } finally {
      await fake.close();
    }
  });

  it("posts failed with the reason", async () => {
    const { schedule: s } = await schedule();
    const { outcome } = await run(s, failingModel());
    expect(outcome).toBe("failed");
    expect(bodies()).toHaveLength(1);
    expect(bodies()[0]).toMatchObject({
      event: "failed",
      status: "failed",
      reason: "model_error",
    });
  });

  it("posts only the chosen events", async () => {
    const { schedule: s } = await schedule({ events: ["failed"] });
    const { row } = await run(s);
    expect(receiver.received).toHaveLength(0);
    expect(row.deliveryStatus).toBe("none");
  });

  it("retries a failed delivery on the next 3 ticks, then gives up; the run is unchanged", async () => {
    const { schedule: s } = await schedule();
    receiver.state.status = 500;
    const { row } = await run(s);
    expect(receiver.received).toHaveLength(1);
    expect((await runRow(row.id)).deliveryStatus).toBe("pending");
    for (let i = 1; i <= 3; i++) {
      await runTick(db, {
        now: () => new Date(NOW.getTime() + i * 15 * 60_000),
        dispatch: async () => {},
      });
      expect(receiver.received).toHaveLength(1 + i);
    }
    const after = await runRow(row.id);
    expect(after).toMatchObject({
      deliveryStatus: "failed",
      deliveryAttempts: 3,
      status: "completed",
    });
    await runTick(db, {
      now: () => new Date(NOW.getTime() + 60 * 60_000),
      dispatch: async () => {},
    });
    expect(receiver.received).toHaveLength(4);
  });

  it("a retry that succeeds marks the delivery sent", async () => {
    const { schedule: s } = await schedule();
    receiver.state.status = 503;
    const { row } = await run(s);
    receiver.state.status = 204;
    await runTick(db, {
      now: () => new Date(NOW.getTime() + 15 * 60_000),
      dispatch: async () => {},
    });
    expect(await runRow(row.id)).toMatchObject({ deliveryStatus: "sent" });
  });

  it("never follows a redirect", async () => {
    const other = await startReceiver();
    try {
      const { schedule: s } = await schedule();
      receiver.state.status = 302;
      receiver.state.location = other.url;
      const { row } = await run(s);
      expect(receiver.received).toHaveLength(1);
      expect(other.received).toHaveLength(0);
      expect((await runRow(row.id)).deliveryStatus).toBe("pending");
    } finally {
      await other.close();
    }
  });

  it("checks the address again at send time, with production rules refusing loopback", async () => {
    const sent = await postWebhook(receiver.url, "whsec_x", "{}", {
      env: { NODE_ENV: "production", VERCEL_ENV: "production" },
    });
    expect(sent).toBe(false);
    expect(receiver.received).toHaveLength(0);
    // The same address is accepted where loopback is allowed (development and tests).
    expect(await postWebhook(receiver.url, "whsec_x", "{}")).toBe(true);
  });

  it("test sends a test event, and remove stops delivery", async () => {
    const { schedule: s, secret } = await schedule();
    const tested = await testScheduleWebhook(db, ownerId, { id: s.id });
    expect(tested.ok && tested.data.delivered).toBe(true);
    expect(bodies()[0].event).toBe("test");
    expect(verify(secret, receiver.received[0])).toBe(true);
    const removed = await removeScheduleWebhook(db, ownerId, { id: s.id });
    expect(removed.ok && removed.data.webhook).toBeNull();
    await run(s);
    expect(receiver.received).toHaveLength(1);
  });

  it("another owner can't set, test or remove the webhook", async () => {
    const { schedule: s } = await schedule();
    const stranger = await seedUser();
    for (const r of [
      await setScheduleWebhook(db, stranger, {
        id: s.id,
        url: receiver.url,
        events: ["completed"],
        content: "link",
      }),
      await testScheduleWebhook(db, stranger, { id: s.id }),
      await removeScheduleWebhook(db, stranger, { id: s.id }),
    ]) {
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.code).toBe("not_found");
    }
  });
});

describe("webhook refusals and secrecy (SR11)", () => {
  let db: Db;
  let ownerId: string;
  let scheduleId: string;

  beforeAll(async () => {
    db = await getDb();
    ownerId = await seedUser();
    const personaId = (await createPersona(db, ownerId, { name: "Pip" })).id;
    const created = await createSchedule(
      db,
      ownerId,
      {
        personaId,
        name: "Briefing",
        instructions: "Summarise.",
        cadence: { kind: "daily", at: "08:00" },
        timeZone: "Europe/London",
      },
      { now: () => NOW },
    );
    if (!created.ok) throw new Error(created.error.message);
    scheduleId = created.data.id;
  });
  afterAll(() => vi.restoreAllMocks());

  const production = { NODE_ENV: "production", VERCEL_ENV: "production" };
  const resolve = async (host: string) =>
    host === "internal.example" ? ["10.0.0.7"] : ["93.184.216.34"];

  it.each([
    ["plain http", "http://hooks.example.com/x"],
    ["a private address", "https://10.0.0.1/hook"],
    ["a name resolving to a private address", "https://internal.example/hook"],
    ["loopback", "http://127.0.0.1:9/hook"],
    ["localhost", "https://localhost/hook"],
    // Built at runtime so the secrets scan doesn't read it as a real credential.
    [
      "credentials in the URL",
      ["https://user", "pass@hooks.example.com/x"].join(":"),
    ],
    ["not a URL", "hooks"],
  ])("refuses %s", async (_label, url) => {
    const r = await setScheduleWebhook(
      db,
      ownerId,
      { id: scheduleId, url, events: ["completed"], content: "link" },
      { env: production, resolve },
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe("invalid_input");
  });

  it("refuses an empty event list or unknown events", async () => {
    for (const events of [[], ["deleted"]]) {
      const r = await setScheduleWebhook(
        db,
        ownerId,
        {
          id: scheduleId,
          url: "https://hooks.example.com/x",
          events,
          content: "link",
        },
        { env: production, resolve },
      );
      expect(r.ok).toBe(false);
    }
  });

  it("stores the address and secret encrypted, shows only the host, and never logs the path", async () => {
    const url =
      "https://hooks.example.com/services/T0SECRET/B0SECRET/xyzSECRET";
    const set = await setScheduleWebhook(
      db,
      ownerId,
      { id: scheduleId, url, events: ["completed"], content: "link" },
      { env: production, resolve },
    );
    if (!set.ok) throw new Error(set.error.message);
    const secret = set.data.signingSecret;
    expect(secret).toMatch(/^whsec_[A-Za-z0-9_-]{32,}$/);
    const [row] = await db
      .select()
      .from(personaSchedules)
      .where(eq(personaSchedules.id, scheduleId));
    expect(
      Buffer.from(row.deliveryUrlCiphertext!).toString("latin1"),
    ).not.toContain("hooks.example.com");
    expect(decryptSecret(row.deliveryUrlCiphertext!)).toBe(url);
    expect(decryptSecret(row.deliverySecretCiphertext!)).toBe(secret);

    // The DTO (and any later read) shows only the host, never the path or secret.
    const listed = await listSchedules(db, ownerId, {
      personaId: row.personaId,
    });
    const shown = JSON.stringify([set.data.schedule, listed]);
    expect(shown).toContain("hooks.example.com");
    for (const leak of ["SECRET", secret]) expect(shown).not.toContain(leak);

    // A log line that happens to include the address keeps only its host.
    const logs: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => {
      logs.push(a.map(String).join(" "));
    });
    logError(
      "schedules.delivery",
      new Error(`fetch failed for ${url}?token=abc`),
    );
    expect(logs.join("\n")).toContain("hooks.example.com");
    expect(logs.join("\n")).not.toMatch(/SECRET|token=abc/);
  });

  it("pnpm secrets:rotate re-encrypts the webhook address and secret", async () => {
    const oldKey = randomBytes(32);
    const newKey = randomBytes(32);
    await db
      .update(personaSchedules)
      .set({
        deliveryUrlCiphertext: encryptSecret(
          "https://hooks.example.com/r",
          oldKey,
        ),
        deliverySecretCiphertext: encryptSecret("whsec_rotate", oldKey),
      })
      .where(eq(personaSchedules.id, scheduleId));
    await rotateSecrets(db, {
      env: {
        APP_ENCRYPTION_KEY: newKey.toString("base64"),
        APP_ENCRYPTION_KEY_PREVIOUS: oldKey.toString("base64"),
      },
    });
    const [row] = await db
      .select()
      .from(personaSchedules)
      .where(eq(personaSchedules.id, scheduleId));
    expect(decryptSecret(row.deliveryUrlCiphertext!, newKey)).toBe(
      "https://hooks.example.com/r",
    );
    expect(decryptSecret(row.deliverySecretCiphertext!, newKey)).toBe(
      "whsec_rotate",
    );
  });
});
