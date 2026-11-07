import { maxUploadBytes, tooLargeMessage } from "../blob";
import { IngestError } from "./types";

/**
 * Checks an uploaded file's bytes before anything is parsed or indexed (009 FR-020,
 * threat-model U1/U2). The declared type and size come from the browser, so this is
 * the check that counts: a PDF must start with `%PDF-`, text and Markdown must be valid
 * UTF-8 with no NUL bytes, and the stored size must be within the limit.
 */
export function checkUploadContent(
  kind: "pdf" | "text" | "markdown",
  bytes: Uint8Array,
  env = process.env,
): void {
  if (bytes.byteLength > maxUploadBytes(env))
    throw new IngestError(tooLargeMessage(env));
  if (kind === "pdf") {
    const head = new TextDecoder("latin1").decode(bytes.subarray(0, 1024));
    if (!head.includes("%PDF-"))
      throw new IngestError("This file doesn't look like a PDF.");
    return;
  }
  if (bytes.includes(0)) throw new IngestError("This file isn't plain text.");
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new IngestError("This file isn't plain text.");
  }
}
