/** Shared Server Action result (contracts/README.md, items 4 and 5). */
export type ErrorCode =
  | "unauthorized"
  | "not_found"
  | "invalid_input"
  | "conflict"
  | "limit_exceeded"
  /** 009 FR-021: a per-owner rate limit was reached (specs/009 contracts/security-checks.md). */
  | "rate_limited"
  | "provider_unavailable"
  | "provider_not_configured"
  | "tool_source_unreachable"
  /** 012: an action that stays off until the owner's recorded review passes (Q14). */
  | "forbidden"
  | "internal";

export type ActionResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      error: { code: ErrorCode; message: string; issues?: unknown };
    };

export const ok = <T>(data: T): ActionResult<T> => ({ ok: true, data });

export const fail = (
  code: ErrorCode,
  message: string,
  issues?: unknown,
): ActionResult<never> => ({
  ok: false,
  error: issues === undefined ? { code, message } : { code, message, issues },
});

/** HTTP status for route handlers using the same codes. */
export const statusFor: Record<ErrorCode, number> = {
  unauthorized: 401,
  not_found: 404,
  invalid_input: 400,
  conflict: 409,
  limit_exceeded: 413,
  rate_limited: 429,
  provider_unavailable: 503,
  provider_not_configured: 424,
  tool_source_unreachable: 502,
  forbidden: 403,
  internal: 500,
};
