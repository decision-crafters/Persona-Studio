/**
 * The owner's answer on a tool approval card. (001 T087, R6: the browser-side mock
 * approval flow, its timers and transition helpers were removed with the mock chat; live
 * chats decide through usePersonaChat and the server.)
 */
export type ToolDecision =
  | "approve"
  /** 027: approve, and allow this tool for the rest of the session (the card's third choice). */
  | "approve-session"
  | "decline";
