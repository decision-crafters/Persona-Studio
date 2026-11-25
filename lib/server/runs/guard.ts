/**
 * Whether durable runs may start on this deployment (007 threat row RR11). On Vercel the
 * Workflow service authenticates and encrypts the engine's traffic. A self-hosted
 * production deployment (Local World or Postgres World) exposes
 * POST /.well-known/workflow/v1/flow with no authentication: anyone who can reach it can
 * forge or replay a workflow or step. The operator must block it at the network edge
 * (docs/deploy.md) and confirm that with WORKFLOW_FLOW_ROUTE_PROTECTED=1; until then runs
 * are refused. Development and tests are unaffected.
 */
type Env = Record<string, string | undefined>;

export function durableRunsAllowed(
  env: Env = process.env,
): { ok: true } | { ok: false; reason: string } {
  if (env.VERCEL === "1") return { ok: true };
  if (env.NODE_ENV !== "production") return { ok: true };
  if (env.WORKFLOW_FLOW_ROUTE_PROTECTED === "1") return { ok: true };
  return {
    ok: false,
    reason:
      "Durable runs (research, room and benchmark runs) are off on this self-hosted deployment until /.well-known/workflow/v1/flow is blocked from outside and WORKFLOW_FLOW_ROUTE_PROTECTED=1 is set (see docs/deploy.md).",
  };
}
