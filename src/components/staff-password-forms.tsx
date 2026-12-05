"use client";

import { useActionState } from "react";
import {
  completeSetPassword,
  requestStaffPasswordReset,
  type ForgotState,
  type SetPasswordState,
} from "@/app/actions/auth";
import { SubmitButton } from "@/components/ui";

const fieldClass =
  "w-full rounded-md border border-[var(--line)] bg-white px-3 py-2.5 text-sm text-[var(--ink)] outline-none ring-[var(--accent)] focus:ring-2";

const forgotInitial: ForgotState = { error: null };
const setInitial: SetPasswordState = { error: null };

export function StaffForgotPasswordForm() {
  const [state, action, pending] = useActionState(
    requestStaffPasswordReset,
    forgotInitial,
  );

  return (
    <form action={action} className="space-y-4" autoComplete="on">
      <div>
        <label
          htmlFor="forgot-email"
          className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink-soft)]"
        >
          Email
        </label>
        <input
          id="forgot-email"
          name="email"
          type="email"
          required
          autoComplete="username"
          className={fieldClass}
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
      {state.ok ? (
        <p
          role="status"
          className="rounded-md border border-[var(--line)] bg-[var(--teal-soft)]/50 px-3 py-2 text-sm text-[var(--ink)]"
        >
          {state.ok}
        </p>
      ) : null}
      <SubmitButton className={pending ? "opacity-70" : ""}>
        {pending ? "Отправляем…" : "Отправить ссылку"}
      </SubmitButton>
    </form>
  );
}

export function SetPasswordForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(
    completeSetPassword,
    setInitial,
  );

  return (
    <form action={action} className="space-y-4" autoComplete="on">
      <input type="hidden" name="token" value={token} />
      <div>
        <label
          htmlFor="new-password"
          className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink-soft)]"
        >
          Новый пароль
        </label>
        <input
          id="new-password"
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          className={fieldClass}
        />
      </div>
      <div>
        <label
          htmlFor="new-password2"
          className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink-soft)]"
        >
          Ещё раз
        </label>
        <input
          id="new-password2"
          name="password2"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          className={fieldClass}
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
        {pending ? "Сохраняем…" : "Сохранить пароль"}
      </SubmitButton>
    </form>
  );
}
