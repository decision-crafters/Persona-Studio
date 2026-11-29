import type { PersonaMessageMetadata } from "./types";

/**
 * #18: a finished reply that answered a question its persona's knowledge doesn't cover,
 * instead of saying so. The page marks it above the text, as well as in the footer.
 */
export function showsUncoveredNotice(
  meta: Pick<PersonaMessageMetadata, "grounded" | "status" | "refusal">,
): boolean {
  return meta.status === "complete" && !meta.grounded && meta.refusal === false;
}
