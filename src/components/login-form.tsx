"use client";

import Link from "next/link";
import { useActionState } from "react";
import {
  loginWithPassword,
  type LoginState,
} from "@/app/actions/auth";
import { ClientAuthLinks } from "@/components/client-phone-auth-forms";
import { SubmitButton } from "@/components/ui";

const initialState: LoginState = { error: null };

export function LoginForm({
  defaultEmail = "",
  defaultPhone = "",
  emailHint,
  emailPlaceholder = "you@example.com",
  phonePlaceholder = "+7 900 000-00-00",
  submitLabel = "Войти",
  idPrefix = "",
  audience = "any",
  orgSlug,
  className = "mt-8 space-y-4",
}: {
  defaultEmail?: string;
  defaultPhone?: string;
  emailHint?: string;
  emailPlaceholder?: string;
  phonePlaceholder?: string;
  submitLabel?: string;
  idPrefix?: string;
  /** client — телефон+пароль; staff — email+пароль; any — email (сотрудники) */
  audience?: "client" | "staff" | "any";
  /** Явный slug мойки (если не из Host) */
  orgSlug?: string;
  className?: string;
}) {
  const [state, action, pending] = useActionState(loginWithPassword, initialState);
  const isClient = audience === "client";
  const loginId = `${idPrefix}${isClient ? "phone" : "email"}`;
  const passwordId = `${idPrefix}password`;
  // Два кабинета = две autocomplete-секции (автоподстановка включена, профили разделены).
  const section = isClient
    ? "section-washcore-client"
    : audience === "staff"
      ? "section-washcore-staff"
      : "section-washcore-login";
  const formName = isClient ? "washcore-client-login" : "washcore-staff-login";

  return (
    <form
      action={action}
      name={formName}
      className={className}
      autoComplete="on"
    >
      <input type="hidden" name="audience" value={audience} />
      {orgSlug ? <input type="hidden" name="org" value={orgSlug} /> : null}
      <div>
        <label
          htmlFor={loginId}
          className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink-soft)]"
        >
          {isClient ? "Телефон" : "Логин (email)"}
        </label>
        {isClient ? (
          <input
            id={loginId}
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete={`${section} tel`}
            required
            defaultValue={defaultPhone}
            placeholder={phonePlaceholder}
            className="w-full rounded-md border border-[var(--line)] bg-white px-3 py-2.5 text-sm text-[var(--ink)] outline-none ring-[var(--accent)] focus:ring-2"
          />
        ) : (
          <input
            id={loginId}
            name="email"
            type="email"
            autoComplete={`${section} username`}
            required
            defaultValue={defaultEmail}
            placeholder={emailPlaceholder}
            className="w-full rounded-md border border-[var(--line)] bg-white px-3 py-2.5 text-sm text-[var(--ink)] outline-none ring-[var(--accent)] focus:ring-2"
          />
        )}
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
          autoComplete={`${section} current-password`}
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
      {isClient ? (
        <ClientAuthLinks />
      ) : (
        <p className="text-center text-sm text-[var(--ink-soft)]">
          <Link
            href="/forgot-password"
            className="font-semibold text-[var(--accent)]"
          >
            Забыл пароль
          </Link>
        </p>
      )}
    </form>
  );
}
