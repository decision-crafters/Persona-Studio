import { afterEach, describe, expect, test, vi } from "vitest";
import { logError, logWarn, redact } from "@/lib/server/log";

/** 009 T006 / threat-model K4: logs never carry secrets, tokens or private text. */
const ENV_SECRET = "env-secret-value-0123456789abcdef";

function captured(spy: { mock: { calls: unknown[][] } }): string {
  return spy.mock.calls.map((c) => c.map(String).join(" ")).join("\n");
}

describe("redacting logger (K4)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  test("drops database query parameters, which can hold message or memory text", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const e = new Error(
      'Failed query: insert into "messages" ("id","parts") values ($1, $2)\nparams: m-1,[{"type":"text","text":"my private diary entry"}]',
    );
    logError("chat.persist", e);
    const out = captured(spy);
    expect(out).toContain("[chat.persist]");
    expect(out).toContain("Failed query");
    expect(out).not.toContain("my private diary entry");
    expect(out).not.toContain("params:");
  });

  test("removes bearer tokens, authorization headers and configured secret values", () => {
    vi.stubEnv("APP_ENCRYPTION_KEY", ENV_SECRET);
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    logError(
      "mcp",
      new Error(
        `401 from server: Authorization: Bearer sk-live-abc123 x-api-key: k-999 echoed ${ENV_SECRET}`,
      ),
    );
    const out = captured(spy);
    expect(out).not.toContain("sk-live-abc123");
    expect(out).not.toContain("k-999");
    expect(out).not.toContain(ENV_SECRET);
    expect(out).toContain("[redacted]");
  });

  test("logs only primitive context values, never objects such as headers or bodies", () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    logWarn("ingest", "slow source", {
      sourceId: "s-1",
      attempt: 2,
      headers: { authorization: "Bearer t-secret" },
      body: "full knowledge text",
    });
    const out = captured(spy);
    expect(out).toContain("sourceId=s-1");
    expect(out).toContain("attempt=2");
    expect(out).not.toContain("t-secret");
    expect(out).not.toContain("full knowledge text");
  });

  test("never logs an error's cause or extra properties", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const e = Object.assign(new Error("request failed"), {
      cause: new Error("Bearer nested-token"),
      requestBody: "secret body",
      code: "ECONNRESET",
    });
    logError("tools", e);
    const out = captured(spy);
    expect(out).toContain("ECONNRESET");
    expect(out).not.toContain("nested-token");
    expect(out).not.toContain("secret body");
  });

  test("removes storage paths, which carry ids and original file names", () => {
    expect(
      redact(
        "not found (knowledge/owner-1/persona-2/0b6f-divorce-notes.pdf) and snapshots/o/p/s/v1.txt",
      ),
    ).toBe("not found ([storage path]) and [storage path]");
  });

  test("012 SR10: the scheduler's secret and its Authorization header never reach a log", () => {
    vi.stubEnv("CRON_SECRET", "scheduler-secret-0123456789abcdef");
    const out = redact(
      "tick refused: authorization: Bearer scheduler-secret-0123456789abcdef (raw scheduler-secret-0123456789abcdef)",
    );
    expect(out).not.toContain("scheduler-secret-0123456789abcdef");
    expect(out).toContain("Bearer [redacted]");
  });

  test("redact() is idempotent and keeps ordinary text", () => {
    expect(redact("source s-1 failed to parse")).toBe(
      "source s-1 failed to parse",
    );
    expect(redact(redact("Bearer abc"))).toBe(redact("Bearer abc"));
  });

  test("010 T5: removes OAuth values from JSON, form bodies, URLs and Basic auth", () => {
    const secrets = [
      "at-abcdefghijklmnopqrstuvwx",
      "rt-abcdefghijklmnopqrstuvwx",
      "client-secret-0123456789",
      "verifier-0123456789abcdef",
      "code-0123456789abcdef",
      "state-0123456789abcdef",
      "Y2xpZW50OnNlY3JldA==",
    ];
    const out = [
      'Raw body: {"access_token":"at-abcdefghijklmnopqrstuvwx","refresh_token":"rt-abcdefghijklmnopqrstuvwx"}',
      "grant_type=authorization_code&code=code-0123456789abcdef&code_verifier=verifier-0123456789abcdef&client_secret=client-secret-0123456789",
      "https://studio.example.com/api/tools/oauth/callback?code=code-0123456789abcdef&state=state-0123456789abcdef&iss=https://a.example",
      'callback {"code":"code-0123456789abcdef","state":"state-0123456789abcdef"}',
      "auth=Basic Y2xpZW50OnNlY3JldA==",
    ].map(redact);
    for (const line of out)
      for (const secret of secrets) expect(line).not.toContain(secret);
    // Ordinary words and error codes stay readable.
    expect(redact("error code: 500, status 401")).toBe(
      "error code: 500, status 401",
    );
  });
});
