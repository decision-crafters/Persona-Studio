import { displayModelName } from "../models/display-name";

/**
 * The chat's mode line (015 US4, #193): "Live · DeepSeek V4.1 Flash" by display name,
 * never the model id, which is in a reply's Details. The test mock shows just "Live".
 */
export function chatModeLabel(
  live: boolean | undefined,
  model?: string,
): string {
  if (!live) return "Demo data";
  return model && model !== "mock"
    ? `Live · ${displayModelName(model)}`
    : "Live";
}
