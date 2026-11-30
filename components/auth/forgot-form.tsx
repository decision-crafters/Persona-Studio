"use client";
import { useRef, useState, type FormEvent } from "react";
import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { validateAuthInput } from "@/lib/auth-validation";
import { AuthBrand, AuthShell } from "./auth-shell";

/** 019 US1: ask for a reset link. The answer is the same for every address (FR-003). */
export function ForgotForm() {
  const [fieldError, setFieldError] = useState<string>();
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get("email") ?? "");
    setError(null);
    setSent(false);
    const problem = validateAuthInput({
      mode: "sign-in",
      email,
      password: "-",
    }).email;
    setFieldError(problem);
    if (problem) return emailRef.current?.focus();
    setPending(true);
    try {
      const r = await fetch("/api/account/reset-request", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      if (r.ok) setSent(true);
      else
        setError(
          r.status === 429
            ? "Too many attempts. Try again in an hour."
            : "Something went wrong. Please try again.",
        );
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthShell>
      <form
        className="auth-card"
        onSubmit={submit}
        noValidate
        aria-describedby="auth-intro"
      >
        <AuthBrand />
        <h1>Forgot your password?</h1>
        <p id="auth-intro">
          Enter the email you sign in with, and we&rsquo;ll send a link to
          choose a new password.
        </p>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="email">Email</FieldLabel>
            <Input
              ref={emailRef}
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              aria-invalid={!!fieldError || undefined}
              aria-describedby={fieldError ? "email-error" : undefined}
            />
            {fieldError && (
              <p id="email-error" className="auth-field-error">
                {fieldError}
              </p>
            )}
          </Field>
        </FieldGroup>
        {error && (
          <p role="alert" className="auth-error">
            <AlertCircle size={16} aria-hidden />
            <span>{error}</span>
          </p>
        )}
        <Button type="submit" disabled={pending}>
          {pending ? "Please wait…" : "Send a reset link"}
        </Button>
        <p role="status">
          {sent &&
            "If that’s the owner’s address, a link is on its way. It works once, for 30 minutes. Check your spam folder too."}
        </p>
      </form>
    </AuthShell>
  );
}
