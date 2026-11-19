/** The run grant's consent line (007 research R4), shown in the start dialog (PR4). */
export function grantConsentText(
  toolName: string,
  maxSearches: number,
): string {
  return `Allow up to ${maxSearches} calls to ${toolName} in this run. It doesn't change the tool's saved setting.`;
}
