import { describe, expect, it } from "vitest";
import { validateAuthInput } from "@/lib/auth-validation";
import { passwordRuleError } from "@/lib/password-rules";

/** 019 T003 (FR-019): one set of password rules for setup, reset, change and the command. */
const of = (n: number) => "x".repeat(n);

describe("password rules", () => {
  it("accepts 10 to 128 characters only", () => {
    expect(passwordRuleError(of(9))).toMatch(/at least 10/);
    expect(passwordRuleError(of(10))).toBeNull();
    expect(passwordRuleError(of(128))).toBeNull();
    expect(passwordRuleError(of(129))).toMatch(/at most 128/);
  });

  it("applies at setup but never at sign-in", () => {
    const email = "owner@example.test";
    for (const n of [9, 129]) {
      expect(
        validateAuthInput({ mode: "setup", email, password: of(n) }).password,
      ).toBe(passwordRuleError(of(n)));
      expect(
        validateAuthInput({ mode: "sign-in", email, password: of(n) }).password,
      ).toBeUndefined();
    }
  });
});
