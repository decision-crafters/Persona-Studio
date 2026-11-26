import { describe, expect, it } from "vitest";
import { validateAuthInput } from "@/lib/auth-validation";

/** #189: inline validation for the sign-in and setup forms. */
describe("validateAuthInput", () => {
  it("asks for both fields when they're empty", () => {
    expect(
      validateAuthInput({ mode: "sign-in", email: " ", password: "" }),
    ).toEqual({
      email: "Enter your email address.",
      password: "Enter your password.",
    });
  });
  it("rejects an address that isn't an email", () => {
    expect(
      validateAuthInput({ mode: "sign-in", email: "owner", password: "x" })
        .email,
    ).toBe("Enter an email address like name@example.com.");
  });
  it("needs 10 characters only when setting up", () => {
    expect(
      validateAuthInput({ mode: "setup", email: "a@b.co", password: "short" }),
    ).toEqual({ password: "Use at least 10 characters." });
    expect(
      validateAuthInput({
        mode: "sign-in",
        email: "a@b.co",
        password: "short",
      }),
    ).toEqual({});
  });
});
