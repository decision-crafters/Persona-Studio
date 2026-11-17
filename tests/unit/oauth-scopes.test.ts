import { describe, expect, it } from "vitest";
import { narrowestScopes } from "@/lib/server/mcp/oauth/scopes";

/**
 * 006 live check (L1): sign-in suggests the narrowest access a server offers. A scope is
 * left out when a narrower variant of it (`S.x` or `S:x`) is also offered, so Google
 * Drive's full `drive` scope isn't requested next to `drive.readonly` and `drive.file`.
 */
describe("narrowestScopes", () => {
  it("leaves out a scope that has narrower variants", () => {
    const g = "https://www.googleapis.com/auth/";
    expect(
      narrowestScopes([`${g}drive`, `${g}drive.readonly`, `${g}drive.file`]),
    ).toEqual([`${g}drive.readonly`, `${g}drive.file`]);
  });

  it("treats `:` as a narrower variant too", () => {
    expect(narrowestScopes(["repo", "repo:status", "read:org"])).toEqual([
      "repo:status",
      "read:org",
    ]);
  });

  it("keeps unrelated scopes and the server's order", () => {
    expect(narrowestScopes(["notes:read", "calendar", "mail"])).toEqual([
      "notes:read",
      "calendar",
      "mail",
    ]);
    expect(narrowestScopes(["drives", "drive"])).toEqual(["drives", "drive"]);
  });

  it("drops duplicates", () => {
    expect(narrowestScopes(["a", "a", "b"])).toEqual(["a", "b"]);
  });
});
