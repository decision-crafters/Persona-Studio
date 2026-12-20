import { describe, expect, it } from "vitest";
import { roomMessagePreview } from "@/lib/rooms/preview";

describe("roomMessagePreview", () => {
  it("joins text parts and clips a long line", () => {
    expect(
      roomMessagePreview([
        { type: "text", text: "The lamp was relit." },
        { type: "data-citation", data: {} },
      ]),
    ).toBe("The lamp was relit.");
    expect(roomMessagePreview([])).toBe("");
    const long = "word ".repeat(40);
    expect(
      roomMessagePreview([{ type: "text", text: long }]).endsWith("…"),
    ).toBe(true);
  });
});
