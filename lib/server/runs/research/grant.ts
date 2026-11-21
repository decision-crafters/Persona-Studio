/** The run grant's consent line (007 research R4), shown in the start dialog (PR4). */
export function grantConsentText(
  toolName: string,
  maxSearches: number,
): string {
  return `Allow up to ${maxSearches} calls to ${toolName} in this run. It doesn't change the tool's saved setting.`;
}

/** The fallback reader's consent (007 US5): bounded by the run's page limit. */
export function readerConsentText(toolName: string, maxPages: number): string {
  return `Allow up to ${maxPages} calls to ${toolName} in this run, only for pages the built-in reader can't read. It doesn't change the tool's saved setting.`;
}

/** The source finder's consent (007 US5): one call, plus its status tool for an async one. */
export function finderConsentText(
  toolName: string,
  statusToolName?: string | null,
): string {
  return statusToolName
    ? `Allow one call to ${toolName} in this run, and calls to ${statusToolName} to check on it for up to 5 minutes. Only the page addresses it suggests are used. It doesn't change the tools' saved settings.`
    : `Allow one call to ${toolName} in this run. Only the page addresses it suggests are used. It doesn't change the tool's saved setting.`;
}
