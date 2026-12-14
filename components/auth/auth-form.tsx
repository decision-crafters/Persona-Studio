"use client";
import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, Aperture, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { authClient } from "@/lib/auth-client";
import { docUrl } from "@/lib/repo-url";
import { validateAuthInput, type AuthFieldErrors } from "@/lib/auth-validation";

const recoveryGuide = docUrl(
  process.env.NEXT_PUBLIC_REPO_URL,
  "account-recovery.md",
);

/**
 * The owner's setup and sign-in form (#189): a way back to the landing page, inline
 * validation in the site's style instead of the browser's pop-ups, and a failed sign-in
 * shown with an icon and on both fields.
 */
export function AuthForm({
  mode,
  resetAvailable = false,
}: {
  mode: "setup" | "sign-in";
  /** 019 FR-001: email reset is set up, so offer it. */
  resetAvailable?: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<AuthFieldErrors>({});
  const [pending, setPending] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const setup = mode === "setup";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    const name = String(form.get("name") ?? "").trim();
    setError(null);
    const errors = validateAuthInput({ mode, email, password });
    setFieldErrors(errors);
    if (errors.email || errors.password) {
      (errors.email ? emailRef : passwordRef).current?.focus();
      return;
    }
    setPending(true);
    const result = setup
      ? await authClient.signUp.email({
          email,
          password,
          name: name || email.split("@")[0],
        })
      : await authClient.signIn.email({ email, password });
    setPending(false);
    if (result.error) {
      setError(
        result.error.message ?? "Something went wrong. Please try again.",
      );
      return;
    }
    router.replace("/studio");
    router.refresh();
  }

  // A failed sign-in marks both fields: the server doesn't say which one was wrong.
  const failed = !!error && !setup;
  const describe = (field: "email" | "password", extra?: string) =>
    [
      fieldErrors[field] ? `${field}-error` : "",
      failed ? "auth-error" : "",
      extra,
    ]
      .filter(Boolean)
      .join(" ") || undefined;

  return (
    <div className="auth-page">
      <header className="auth-header">
        <Link href="/" className="auth-back">
          <ArrowLeft size={16} aria-hidden /> Back to Persona Studio
        </Link>
      </header>
      <main className="auth-main">
        <form
          className="auth-card"
          onSubmit={submit}
          noValidate
          aria-describedby="auth-intro"
        >
          <div className="brand">
            <Aperture size={25} aria-hidden />
            <span>
              persona<span className="brand-light">studio</span>
              <span className="brand-dot">.</span>
            </span>
          </div>
          <h1>{setup ? "Set up your studio" : "Welcome back"}</h1>
          <p id="auth-intro">
            {setup
              ? "Create the owner account for this deployment. Only one account can exist, and further sign-ups are refused."
              : "Sign in as the owner of this studio. Each Persona Studio deployment has one owner."}
          </p>
          <FieldGroup>
            {setup && (
              <Field>
                <FieldLabel htmlFor="name">Your name</FieldLabel>
                <Input
                  id="name"
                  name="name"
                  autoComplete="name"
                  maxLength={80}
                />
              </Field>
            )}
            <Field>
              <FieldLabel htmlFor="email">Email</FieldLabel>
              <Input
                ref={emailRef}
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                aria-invalid={!!fieldErrors.email || failed || undefined}
                aria-describedby={describe("email")}
              />
              {fieldErrors.email && (
                <p id="email-error" className="auth-field-error">
                  {fieldErrors.email}
                </p>
              )}
            </Field>
            <Field>
              <FieldLabel htmlFor="password">Password</FieldLabel>
              <Input
                ref={passwordRef}
                id="password"
                name="password"
                type="password"
                autoComplete={setup ? "new-password" : "current-password"}
                aria-invalid={!!fieldErrors.password || failed || undefined}
                aria-describedby={describe(
                  "password",
                  setup ? "password-hint" : undefined,
                )}
              />
              {setup && (
                <FieldDescription id="password-hint">
                  At least 10 characters.
                </FieldDescription>
              )}
              {fieldErrors.password && (
                <p id="password-error" className="auth-field-error">
                  {fieldErrors.password}
                </p>
              )}
            </Field>
          </FieldGroup>
          {error && (
            <p id="auth-error" role="alert" className="auth-error">
              <AlertCircle size={16} aria-hidden />
              <span>{error}</span>
            </p>
          )}
          <Button type="submit" disabled={pending}>
            {pending
              ? "Please wait…"
              : setup
                ? "Create owner account"
                : "Sign in"}
          </Button>
          {!setup && resetAvailable && (
            <p className="auth-help">
              <Link href="/sign-in/forgot">Forgot your password?</Link>
            </p>
          )}
          {!setup && !resetAvailable && (
            <p className="auth-help">
              Forgot your password? Email reset isn&rsquo;t set up for this
              studio. Whoever deployed it can set a new one
              {recoveryGuide ? (
                <>
                  : see <a href={recoveryGuide}>how to get back in</a>.
                </>
              ) : (
                ": see docs/account-recovery.md in its source code."
              )}
            </p>
          )}
        </form>
      </main>
    </div>
  );
}
