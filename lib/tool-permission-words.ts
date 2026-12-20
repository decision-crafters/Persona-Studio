/**
 * Owner-facing words for tool permission states. The persona Tools tab, the
 * persona editor, the persona context panel, a room's tool permissions, and
 * Settings use the same labels. The owner approved this set.
 *
 * "Needs review" stays for a room or schedule list that no longer matches what
 * was confirmed. That state is broader than a changed tool definition, so it is
 * not renamed to Paused.
 */
export const PERMISSION_ASKS_FIRST = "Asks first";
export const PERMISSION_OFF = "Off";
export const PERMISSION_PAUSED = "Paused";
export const PERMISSION_RUNS_WITHOUT_CARD = "Runs without a card";
export const PERMISSION_NEEDS_REVIEW = "Needs review";
export const KIND_READ = "Read";
export const KIND_CAN_CHANGE_DATA = "Can change data";
export const KIND_UNKNOWN = "Unknown · treated as can change data";

export function personaPermissionWord(
  permission: "auto" | "approval" | "off",
): string {
  if (permission === "off") return PERMISSION_OFF;
  if (permission === "auto") return PERMISSION_RUNS_WITHOUT_CARD;
  return PERMISSION_ASKS_FIRST;
}

export function toolKindWord(kind: "read" | "write" | "unknown"): string {
  if (kind === "read") return KIND_READ;
  if (kind === "unknown") return KIND_UNKNOWN;
  return KIND_CAN_CHANGE_DATA;
}

export function roomToolStateWord(
  inThisRoom: "no-card" | "card" | "needs-review" | "off",
): string {
  if (inThisRoom === "no-card") return PERMISSION_RUNS_WITHOUT_CARD;
  if (inThisRoom === "needs-review") return PERMISSION_NEEDS_REVIEW;
  if (inThisRoom === "off") return PERMISSION_OFF;
  return PERMISSION_ASKS_FIRST;
}

export function roomSwitchWord(view: {
  on: boolean;
  needsReview: boolean;
  permissions?: { inThisRoom: string }[];
}): string {
  if (!view.on) return PERMISSION_OFF;
  if (view.needsReview) return PERMISSION_NEEDS_REVIEW;
  if (
    view.permissions &&
    !view.permissions.some((p) => p.inThisRoom === "no-card")
  )
    return PERMISSION_NEEDS_REVIEW;
  return PERMISSION_RUNS_WITHOUT_CARD;
}
