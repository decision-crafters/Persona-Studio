import { passwordRuleError } from "./password-rules";

/**
 * #189: the sign-in and setup forms check their own fields, with messages in the site's
 * style, instead of the browser's "Please fill out this field." pop-ups.
 */
export type AuthFieldErrors = { email?: string; password?: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateAuthInput(input: {
  mode: "setup" | "sign-in";
  email: string;
  password: string;
}): AuthFieldErrors {
  const errors: AuthFieldErrors = {};
  const email = input.email.trim();
  if (!email) errors.email = "Enter your email address.";
  else if (!EMAIL.test(email))
    errors.email = "Enter an email address like name@example.com.";
  if (!input.password) errors.password = "Enter your password.";
  else if (input.mode === "setup")
    errors.password = passwordRuleError(input.password) ?? undefined;
  return errors;
}
