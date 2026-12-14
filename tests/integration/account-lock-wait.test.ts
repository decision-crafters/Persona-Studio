import { describe, expect, it } from "vitest";
import {
  lockWaitKey,
  lockWaitVerdict,
  type LockWait,
} from "../races/account-races";

/**
 * 019 T055 follow-up (owner's #147 review, CodeRabbit): the race script's lock-wait check
 * uses client keys the database accepts, and passes only when every waiter was refused.
 */
const busy = { ok: false, scope: "total", retryAfterSeconds: 2 } as const;
const run = (over: Partial<LockWait> = {}): LockWait => ({
  waiting: 0,
  ms: 4000,
  outcomes: Array.from({ length: 12 }, () => ({ result: busy })),
  errors: [],
  ...over,
});

describe("the lock-wait check", () => {
  it("uses distinct client keys that fit account_events_client_key", () => {
    const keys = Array.from({ length: 12 }, (_, i) => lockWaitKey(i));
    for (const k of keys) expect(k).toMatch(/^([0-9a-f]{64}|untrusted)$/);
    expect(new Set(keys).size).toBe(12);
  });

  it("passes when every wait gave up and was refused, and breaks without the timeout", () => {
    const [timed, open] = lockWaitVerdict(
      run(),
      run({ waiting: 12, ms: 7000 }),
    );
    expect(timed.outcome).toBe("pass");
    expect(open.outcome).toBe("pass");
  });

  it("fails when a wait was still waiting at the deadline", () => {
    expect(
      lockWaitVerdict(run({ waiting: 1 }), run({ waiting: 12 }))[0],
    ).toMatchObject({ outcome: "fail" });
  });

  it("is an error, never a pass, when a waiter threw", () => {
    const outcomes = run().outcomes.slice();
    outcomes[3] = { error: "DrizzleQueryError" };
    const [timed] = lockWaitVerdict(
      run({ outcomes, errors: ["DrizzleQueryError"] }),
      run({ waiting: 12 }),
    );
    expect(timed.outcome).toBe("error");
    expect(timed.detail).toContain("DrizzleQueryError");
  });

  it("fails when a waiter got through instead of being refused", () => {
    const outcomes = run().outcomes.slice();
    outcomes[0] = { result: { ok: true } };
    expect(
      lockWaitVerdict(run({ outcomes }), run({ waiting: 12 }))[0],
    ).toMatchObject({ outcome: "fail" });
  });

  it("is an error when a waiter failed after the lock was released, without the timeout", () => {
    const [, open] = lockWaitVerdict(
      run(),
      run({ waiting: 12, errors: ["DrizzleQueryError"] }),
    );
    expect(open).toMatchObject({ outcome: "error" });
    expect(open.detail).toContain("DrizzleQueryError");
  });

  it("is inconclusive when nothing waited without the timeout", () => {
    expect(lockWaitVerdict(run(), run())[1]).toMatchObject({
      outcome: "inconclusive",
    });
  });
});
