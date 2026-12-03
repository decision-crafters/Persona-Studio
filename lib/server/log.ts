/**
 * The one place server code writes logs (009 research R4, threat-model K4).
 *
 * Logs carry the scope, the error's name and code, a redacted message and primitive
 * context values (ids, counts). They never carry query parameters, headers, request
 * bodies, an error's cause or extra properties, or the values of configured secrets.
 * Direct `console` use in lib/ and app/ is a lint error outside this file.
 */

type Primitive = string | number | boolean | null | undefined;
export type LogContext = Record<string, unknown>;

const SECRET_ENV_NAME = /KEY|SECRET|TOKEN|PASSWORD|CREDENTIAL/i;
const MAX_MESSAGE = 500;
const ID_LIKE = /^[\w.:@/-]{1,120}$/;

/** Values of configured secrets (env vars whose name looks secret), longest first. */
function secretValues(): string[] {
  return Object.entries(process.env)
    .filter(([k, v]) => SECRET_ENV_NAME.test(k) && v && v.trim().length >= 8)
    .map(([, v]) => v!.trim())
    .sort((a, b) => b.length - a.length);
}

/** Removes secrets and private payloads from a log message. Idempotent. */
export function redact(text: string): string {
  let out = text;
  // Database errors append bound parameters, which can hold message or memory text.
  out = out.replace(/\bparams:[\s\S]*$/i, "[redacted params]");
  // Bearer tokens and credential-like header values.
  out = out.replace(/\bBearer\s+[^\s,;"']+/gi, "Bearer [redacted]");
  out = out.replace(
    /\b(authorization|proxy-authorization|x-api-key|api-key|cookie|set-cookie)\s*[:=]\s*(?!Bearer \[redacted\])[^\s,;"']+/gi,
    "$1: [redacted]",
  );
  // 010 FR-014 / threat-model T5: OAuth values in query strings, form bodies and JSON
  // (an OAuth library error can carry the raw response body).
  out = out.replace(
    /("?)\b(access_token|refresh_token|id_token|client_secret|code_verifier)\1(\s*[:=]\s*)("?)[^\s&,;"'}]+\4/gi,
    "$1$2$1$3$4[redacted]$4",
  );
  out = out.replace(
    /((?:^|[?&\s])(?:code|state)=)[^\s&#"']+/gi,
    "$1[redacted]",
  );
  out = out.replace(/("(?:code|state)"\s*:\s*")[^"]*"/gi, '$1[redacted]"');
  // Basic credentials (client id and secret) in an Authorization header.
  out = out.replace(/\bBasic\s+[A-Za-z0-9+/=]{8,}/g, "Basic [redacted]");
  // 012 SR11: a URL's path and query can be its secret (webhook paths such as Slack's
  // /services/T…/B…/…, signed links). Keep only the scheme and host.
  out = out.replace(
    /\b(https?:\/\/[^\s/?#"'<>)\]]+)[/?#][^\s"'<>)\]]*/gi,
    "$1/[path]",
  );
  // Storage paths carry owner and persona ids and the original file name.
  out = out.replace(
    /\b(?:knowledge|snapshots|avatars)\/[^\s)"'\],]+/g,
    "[storage path]",
  );
  for (const v of secretValues()) out = out.split(v).join("[redacted]");
  return out.length > MAX_MESSAGE ? `${out.slice(0, MAX_MESSAGE)}…` : out;
}

function describe(error: unknown): string {
  if (error instanceof Error) {
    const code = (error as { code?: unknown }).code;
    const name = error.name || "Error";
    const head =
      typeof code === "string" || typeof code === "number"
        ? `${name}(${code})`
        : name;
    return `${head}: ${redact(error.message ?? "")}`;
  }
  if (typeof error === "string") return redact(error);
  return "non-error value";
}

function context(ctx: LogContext | undefined): string {
  if (!ctx) return "";
  const parts: string[] = [];
  for (const [k, v] of Object.entries(ctx)) {
    const isPrimitive =
      v === null || ["string", "number", "boolean"].includes(typeof v);
    if (!isPrimitive) continue; // objects (headers, bodies, rows) are never logged
    // Context is for ids and counts. Free text (knowledge, memory, messages) is omitted.
    const value = String(v as Primitive);
    parts.push(
      `${k}=${ID_LIKE.test(value) ? redact(value) : "[text omitted]"}`,
    );
  }
  return parts.length ? ` ${parts.join(" ")}` : "";
}

export function logError(scope: string, error: unknown, ctx?: LogContext) {
  // eslint-disable-next-line no-console
  console.error(`[${scope}] ${describe(error)}${context(ctx)}`);
}

export function logWarn(scope: string, message: string, ctx?: LogContext) {
  // eslint-disable-next-line no-console
  console.warn(`[${scope}] ${redact(message)}${context(ctx)}`);
}

/** An event worth keeping, with ids and counts only (022 FR-017: never arguments or results). */
export function logInfo(scope: string, message: string, ctx?: LogContext) {
  // eslint-disable-next-line no-console
  console.info(`[${scope}] ${redact(message)}${context(ctx)}`);
}
