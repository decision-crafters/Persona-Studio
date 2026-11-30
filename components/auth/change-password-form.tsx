"use client";
import { useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { PASSWORD_MIN, passwordRuleError } from "@/lib/password-rules";
import { changePassword } from "@/lib/server/actions/account";

type Name = "current" | "next" | "again";

/** Settings → Account: change the password (019 US3). Other sessions are signed out. */
export function ChangePasswordForm() {
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const refs = {
    current: useRef<HTMLInputElement>(null),
    next: useRef<HTMLInputElement>(null),
    again: useRef<HTMLInputElement>(null),
  };
  const [errors, setErrors] = useState<Partial<Record<Name, string>>>({});
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);

  function show(found: Partial<Record<Name, string>>) {
    setErrors(found);
    const first = (["current", "next", "again"] as const).find((n) => found[n]);
    if (first) refs[first].current?.focus();
    return !!first;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const value = (n: Name) => String(data.get(n) ?? "");
    setMessage(null);
    const found = {
      current: value("current") ? undefined : "Enter your current password.",
      next: passwordRuleError(value("next")) ?? undefined,
      again:
        value("again") === value("next")
          ? undefined
          : "The passwords don’t match.",
    };
    if (show(found)) return;
    setBusy(true);
    try {
      const r = await changePassword({
        currentPassword: value("current"),
        newPassword: value("next"),
      });
      if (r.ok) {
        form.current?.reset();
        setMessage({
          ok: true,
          text: "Your password changed. Every other session was signed out.",
        });
        return;
      }
      const field = (r.error.issues as { field?: string } | undefined)?.field;
      if (field === "currentPassword") show({ current: r.error.message });
      else if (field === "newPassword") show({ next: r.error.message });
      else setMessage({ ok: false, text: r.error.message });
    } catch {
      setMessage({
        ok: false,
        text: "Something went wrong. Your password may not have changed.",
      });
    } finally {
      setBusy(false);
    }
  }

  const field = (
    name: Name,
    label: string,
    autoComplete: string,
    hint?: string,
  ) => (
    <Field>
      <FieldLabel htmlFor={`${id}-${name}`}>{label}</FieldLabel>
      <Input
        ref={refs[name]}
        id={`${id}-${name}`}
        name={name}
        type="password"
        autoComplete={autoComplete}
        aria-invalid={!!errors[name] || undefined}
        aria-describedby={
          [
            errors[name] ? `${id}-${name}-error` : "",
            hint ? `${id}-${name}-hint` : "",
          ]
            .filter(Boolean)
            .join(" ") || undefined
        }
      />
      {hint && (
        <FieldDescription id={`${id}-${name}-hint`}>{hint}</FieldDescription>
      )}
      {errors[name] && (
        <p id={`${id}-${name}-error`} className="text-destructive">
          {errors[name]}
        </p>
      )}
    </Field>
  );

  return (
    <form
      ref={form}
      onSubmit={submit}
      noValidate
      aria-labelledby={`${id}-title`}
    >
      <h4 id={`${id}-title`}>Password</h4>
      <FieldGroup>
        {field("current", "Current password", "current-password")}
        {field(
          "next",
          "New password",
          "new-password",
          `At least ${PASSWORD_MIN} characters. Every other session will be signed out.`,
        )}
        {field("again", "New password again", "new-password")}
      </FieldGroup>
      <Button type="submit" variant="outline" disabled={busy}>
        {busy ? "Changing…" : "Change password"}
      </Button>
      <p
        role={message?.ok === false ? "alert" : "status"}
        className={message?.ok === false ? "text-destructive" : undefined}
      >
        {message?.text}
      </p>
    </form>
  );
}
