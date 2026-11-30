"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { PASSWORD_MIN, passwordRuleError } from "@/lib/password-rules";
import { takeResetToken } from "@/lib/reset-token-reader";
import { AuthBrand, AuthShell } from "./auth-shell";

type State = "reading" | "ready" | "bad-link" | "done";

/**
 * 019 US1: choose a new password with a reset link. The token is taken out of the address
 * at once, kept in memory only, and sent in the request body (FR-007).
 */
export function ResetForm() {
  const token = useRef<string | null>(null);
  const [state, setState] = useState<State>("reading");
  const [errors, setErrors] = useState<{ password?: string; again?: string }>(
    {},
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const passwordRef = useRef<HTMLInputElement>(null);
  const againRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const read = () => {
      const found = takeResetToken(window.location, window.history);
      if (found) token.current = found;
      setError(null);
      setState(token.current ? "ready" : "bad-link");
    };
    read();
    // A newer link opened in the same tab changes only the fragment.
    const onHash = () => {
      if (window.location.hash) read();
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    if (state === "done" || state === "bad-link") headingRef.current?.focus();
  }, [state]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    const again = String(form.get("again") ?? "");
    setError(null);
    const next = {
      password: passwordRuleError(password) ?? undefined,
      again: again === password ? undefined : "The passwords don’t match.",
    };
    setErrors(next);
    if (next.password) return passwordRef.current?.focus();
    if (next.again) return againRef.current?.focus();
    setPending(true);
    try {
      const r = await fetch("/api/account/reset", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: token.current, password }),
        referrerPolicy: "no-referrer",
      });
      if (r.ok) {
        token.current = null;
        return setState("done");
      }
      const body = await r.json().catch(() => null);
      const code = body?.error?.code;
      if (code === "invalid_link") {
        token.current = null;
        return setState("bad-link");
      }
      if (code === "invalid_password") {
        setErrors({ password: body.error.message });
        return passwordRef.current?.focus();
      }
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

  if (state === "done")
    return (
      <AuthShell>
        <div className="auth-card">
          <AuthBrand />
          <h1 ref={headingRef} tabIndex={-1}>
            Your password changed
          </h1>
          <p role="status">
            Every session was signed out. Sign in with your new password.
          </p>
          <Link href="/sign-in">Sign in</Link>
        </div>
      </AuthShell>
    );

  if (state === "bad-link")
    return (
      <AuthShell>
        <div className="auth-card">
          <AuthBrand />
          <h1 ref={headingRef} tabIndex={-1}>
            This link doesn&rsquo;t work
          </h1>
          <p role="alert">
            It may have expired, been used already, or been replaced by a newer
            one. Nothing was changed.
          </p>
          <Link href="/sign-in/forgot">Send a new link</Link>
        </div>
      </AuthShell>
    );

  return (
    <AuthShell>
      <form
        className="auth-card"
        onSubmit={submit}
        noValidate
        aria-describedby="auth-intro"
      >
        <AuthBrand />
        <h1>Choose a new password</h1>
        <p id="auth-intro">
          Every session will be signed out, and you&rsquo;ll sign in again.
        </p>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="password">New password</FieldLabel>
            <Input
              ref={passwordRef}
              id="password"
              name="password"
              type="password"
              autoComplete="new-password"
              aria-invalid={!!errors.password || undefined}
              aria-describedby={
                errors.password
                  ? "password-error password-hint"
                  : "password-hint"
              }
            />
            <FieldDescription id="password-hint">
              At least {PASSWORD_MIN} characters.
            </FieldDescription>
            {errors.password && (
              <p id="password-error" className="auth-field-error">
                {errors.password}
              </p>
            )}
          </Field>
          <Field>
            <FieldLabel htmlFor="again">New password again</FieldLabel>
            <Input
              ref={againRef}
              id="again"
              name="again"
              type="password"
              autoComplete="new-password"
              aria-invalid={!!errors.again || undefined}
              aria-describedby={errors.again ? "again-error" : undefined}
            />
            {errors.again && (
              <p id="again-error" className="auth-field-error">
                {errors.again}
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
        <Button type="submit" disabled={pending || state !== "ready"}>
          {pending ? "Please wait…" : "Change password"}
        </Button>
      </form>
    </AuthShell>
  );
}
