/**
 * A tool source is Google Drive when it lists Drive's three read tools (research R1).
 * Recognition never looks at the URL, so the product carries no Drive preset (Q12):
 * any server exposing these tools with Google's shapes works.
 */
export const DRIVE_REQUIRED_READ_TOOLS = [
  "search_files",
  "get_file_metadata",
  "read_file_content",
] as const;

export function isDriveToolSource(toolNames: readonly string[]): boolean {
  return DRIVE_REQUIRED_READ_TOOLS.every((name) => toolNames.includes(name));
}
