"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Aperture } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { authClient } from "@/lib/auth-client";

export function AuthForm({ mode }: { mode: "setup" | "sign-in" }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const setup = mode === "setup";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    const name = String(form.get("name") ?? "").trim();
    setPending(true);
    setError(null);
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

  return (
    <main className="auth-page">
      <form
        className="auth-card"
        onSubmit={submit}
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
            : "Sign in as the owner of this studio."}
        </p>
        <FieldGroup>
          {setup && (
            <Field>
              <FieldLabel htmlFor="name">Your name</FieldLabel>
              <Input id="name" name="name" autoComplete="name" maxLength={80} />
            </Field>
          )}
          <Field>
            <FieldLabel htmlFor="email">Email</FieldLabel>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="password">Password</FieldLabel>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete={setup ? "new-password" : "current-password"}
              minLength={10}
              required
            />
            {setup && (
              <FieldDescription>At least 10 characters.</FieldDescription>
            )}
          </Field>
        </FieldGroup>
        {error && (
          <p role="alert" className="auth-error">
            {error}
          </p>
        )}
        <Button type="submit" disabled={pending}>
          {pending
            ? "Please wait…"
            : setup
              ? "Create owner account"
              : "Sign in"}
        </Button>
      </form>
    </main>
  );
}
