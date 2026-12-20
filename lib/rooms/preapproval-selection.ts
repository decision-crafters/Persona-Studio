/**
 * 022: which tools the owner has ticked in "Turn on for this room". Kept as `personaId:toolId`
 * keys, so the ticks survive the page refreshing with a new list (the owner's #105 review).
 */
type Entry = { personaId: string; toolId: string };

const keyOf = (e: Entry) => `${e.personaId}:${e.toolId}`;

/**
 * While the room switch is Off, nothing starts ticked: the list is a choice still to
 * confirm, not the current state (#167). When the switch is already on and the list
 * needs review, every listed tool starts ticked so the owner can untick.
 */
export function initialSelection(
  entries: readonly Entry[],
  ticked = true,
): string[] {
  return ticked ? entries.map(keyOf) : [];
}

/**
 * The ticked tools still on the list, in its order. A tool that appeared since the owner
 * ticked is not included, and one that left is not sent.
 */
export function selectionToSend(
  picked: readonly string[],
  entries: readonly Entry[],
): Entry[] {
  const ticked = new Set(picked);
  return entries
    .filter((e) => ticked.has(keyOf(e)))
    .map(({ personaId, toolId }) => ({ personaId, toolId }));
}
