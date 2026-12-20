import { describe, expect, it } from "vitest";
import {
  initialSelection,
  selectionToSend,
} from "@/lib/rooms/preapproval-selection";

/**
 * The owner's #105 review: when a confirmation is refused because a tool changed, the page
 * refreshes with a new list. The owner's ticks carry over for the tools still listed; a tool
 * that appeared since is not ticked for them; a tool that left is not sent.
 */
const e = (personaId: string, toolId: string) => ({ personaId, toolId });

describe("room pre-approval selection", () => {
  it("starts with every listed tool ticked when the switch is already on", () => {
    expect(initialSelection([e("a", "1"), e("b", "2")])).toEqual([
      "a:1",
      "b:2",
    ]);
  });
  it("starts with nothing ticked while the switch is Off", () => {
    expect(initialSelection([e("a", "1"), e("b", "2")], false)).toEqual([]);
  });

  it("keeps the owner's ticks across a new list, and never ticks a new tool", () => {
    const picked = ["a:1"]; // the owner unticked b:2
    const now = [e("a", "1"), e("b", "2"), e("c", "3")];
    expect(selectionToSend(picked, now)).toEqual([e("a", "1")]);
  });

  it("drops a ticked tool that is no longer listed", () => {
    expect(selectionToSend(["a:1", "b:2"], [e("b", "2")])).toEqual([
      e("b", "2"),
    ]);
  });
});
