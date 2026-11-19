import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { durableRunsAllowed } from "@/lib/server/runs/guard";

/**
 * 007 threat row RR11: the engine's flow route has no authentication off Vercel, so a
 * self-hosted production deployment refuses runs until the operator confirms it is blocked
 * at the edge. And the app never creates token-only public webhooks.
 */
describe("durable runs guard", () => {
  it("allows Vercel, development and tests", () => {
    expect(durableRunsAllowed({ VERCEL: "1", NODE_ENV: "production" })).toEqual(
      { ok: true },
    );
    expect(durableRunsAllowed({ NODE_ENV: "development" })).toEqual({
      ok: true,
    });
    expect(durableRunsAllowed({ NODE_ENV: "test" })).toEqual({ ok: true });
  });

  it("refuses self-hosted production until the flow route is confirmed protected", () => {
    const r = durableRunsAllowed({
      NODE_ENV: "production",
      WORKFLOW_TARGET_WORLD: "@workflow/world-postgres",
    });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason).toContain("/.well-known/workflow/v1/flow");
    expect(
      durableRunsAllowed({
        NODE_ENV: "production",
        WORKFLOW_FLOW_ROUTE_PROTECTED: "1",
      }),
    ).toEqual({ ok: true });
  });

  it("never uses createWebhook (a public route authorized by its token alone)", () => {
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (
          /\.(ts|tsx|mts)$/.test(f) &&
          readFileSync(p, "utf8").includes("createWebhook")
        )
          hits.push(p);
      }
    };
    for (const d of ["lib", "app", "components"]) walk(d);
    expect(hits).toEqual([]);
  });
});
