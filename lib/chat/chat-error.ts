/**
 * The text the chat screen shows for a failed request (009 S-V6,
 * contracts/security-checks.md). The AI SDK puts the response body in the error's message,
 * so a refusal from `/api/chat` arrives as `{"error":{"code":…,"message":…}}`.
 *
 * Only fixed sentences are shown. For `rate_limited` the server's message is used when it is
 * the contract's sentence ("You've hit the limit for {action}. Try again in {n} min."), so the
 * owner sees how long to wait; any other text falls back to a fixed limit sentence and never
 * reaches the screen.
 */
const GENERIC = "The response failed. Try again.";
const LIMIT_FALLBACK = "You've hit the chat limit. Try again in a few minutes.";
const LIMIT_SENTENCE =
  /^You've hit the limit for [a-z -]{1,40}\. Try again in \d{1,4} min\.$/;

// A Map, so a code such as "toString" can't reach an inherited object property.
const FIXED = new Map<string, string>([
  [
    "provider_not_configured",
    "Add a model key (OLLAMA_API_KEY) in your deployment settings to chat.",
  ],
  ["unauthorized", "Your session expired. Sign in again."],
]);

/** The route's `{"error":{…}}` body, or null when the text isn't one. */
function parse(message: string): { code?: string; message?: string } | null {
  try {
    const body = JSON.parse(message) as {
      error?: { code?: unknown; message?: unknown };
    };
    const e = body?.error;
    if (!e || typeof e !== "object") return null;
    return {
      code: typeof e.code === "string" ? e.code : undefined,
      message: typeof e.message === "string" ? e.message : undefined,
    };
  } catch {
    return null;
  }
}

export function chatErrorText(message: string): string {
  const body = parse(message);
  if (body) {
    // A structured error is read by its code only, never by words in its text.
    if (body.code === "rate_limited")
      return body.message && LIMIT_SENTENCE.test(body.message)
        ? body.message
        : LIMIT_FALLBACK;
    return (body.code && FIXED.get(body.code)) || GENERIC;
  }
  // Not the route's JSON (older or wrapped errors): match a known code in the text.
  if (message.includes("rate_limited")) return LIMIT_FALLBACK;
  for (const [known, text] of FIXED) if (message.includes(known)) return text;
  return GENERIC;
}
