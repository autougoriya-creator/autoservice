"use client";

import { useActionState } from "react";
import {
  loginWithPassword,
  type LoginState,
} from "@/app/actions/auth";
import { SubmitButton } from "@/components/ui";

const initialState: LoginState = { error: null };

export function LoginForm({
  defaultEmail = "",
  emailHint,
  emailPlaceholder = "you@example.com",
  submitLabel = "Войти",
  idPrefix = "",
  audience = "any",
  className = "mt-8 space-y-4",
}: {
  defaultEmail?: string;
  emailHint?: string;
  emailPlaceholder?: string;
  submitLabel?: string;
  idPrefix?: string;
  /** client — только CLIENT; staff — OWNER/ADMIN/STAFF; any — все демо */
  audience?: "client" | "staff" | "any";
  className?: string;
}) {
  const [state, action, pending] = useActionState(loginWithPassword, initialState);
  const emailId = `${idPrefix}email`;
  const passwordId = `${idPrefix}password`;
  // Разные autocomplete, чтобы менеджер паролей не подставлял владельца в форму клиента.
  const emailAutoComplete =
    audience === "client"
      ? "email"
      : audience === "staff"
        ? "username"
        : "username";
  const passwordAutoComplete =
    audience === "client" ? "new-password" : "current-password";

  return (
    <form action={action} className={className} autoComplete="on">
      <input type="hidden" name="audience" value={audience} />
      <div>
        <label
          htmlFor={emailId}
          className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink-soft)]"
        >
          Логин (email)
        </label>
        <input
          id={emailId}
          name="email"
          type="email"
          autoComplete={emailAutoComplete}
          required
          defaultValue={defaultEmail}
          placeholder={emailPlaceholder}
          className="w-full rounded-md border border-[var(--line)] bg-white px-3 py-2.5 text-sm text-[var(--ink)] outline-none ring-[var(--accent)] focus:ring-2"
        />
        {emailHint ? (
          <p className="mt-1.5 text-xs text-[var(--ink-soft)]">{emailHint}</p>
        ) : null}
      </div>

      <div>
        <label
          htmlFor={passwordId}
          className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink-soft)]"
        >
          Пароль
        </label>
        <input
          id={passwordId}
          name="password"
          type="password"
          autoComplete={passwordAutoComplete}
          required
          minLength={8}
          className="w-full rounded-md border border-[var(--line)] bg-white px-3 py-2.5 text-sm text-[var(--ink)] outline-none ring-[var(--accent)] focus:ring-2"
        />
      </div>

      {state.error ? (
        <p
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
        >
          {state.error}
        </p>
      ) : null}

      <SubmitButton className={pending ? "opacity-70" : ""}>
        {pending ? "Входим…" : submitLabel}
      </SubmitButton>
    </form>
  );
}
