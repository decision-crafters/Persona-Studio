import { describe, expect, test } from "vitest";
import { newUserMessage, toViewMessage } from "@/lib/chat/to-view";
import type { PersonaUIMessage } from "@/lib/chat/types";

/**
 * 010 live check (2026-11-08): a message sent from the browser had no time of its own
 * until a reload, so the transcript showed "now" each time the list changed and an
 * approval moved it forward. A new message now carries the time it was sent.
 */
describe("message times in the transcript", () => {
  test("a new message carries the time it was sent", () => {
    expect(newUserMessage("Search Notion", "2026-11-08T16:56:00.000Z")).toEqual(
      {
        text: "Search Notion",
        metadata: {
          grounded: false,
          invalidMarkers: [],
          model: "",
          status: "complete",
          createdAt: "2026-11-08T16:56:00.000Z",
        },
      },
    );
  });

  test("its time is shown even when the list changes later", () => {
    const sent = newUserMessage("Search Notion", "2026-11-08T16:56:00.000Z");
    const message: PersonaUIMessage = {
      id: "u1",
      role: "user",
      parts: [{ type: "text", text: sent.text }],
      metadata: sent.metadata,
    };
    // A later render passes a later fallback; the message's own time wins.
    expect(
      toViewMessage(message, "2026-11-08T16:59:00.000Z").metadata.createdAt,
    ).toBe("2026-11-08T16:56:00.000Z");
  });
});
