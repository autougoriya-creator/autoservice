"use client";

import { useActionState } from "react";
import {
  cancelPlatformTwoFactor,
  verifyPlatformTwoFactor,
  type LoginState,
} from "@/app/actions/auth";
import { SubmitButton } from "@/components/ui";

const initialState: LoginState = { error: null };

export function PlatformTwoFactorForm({ email }: { email: string }) {
  const [state, action, pending] = useActionState(
    verifyPlatformTwoFactor,
    initialState,
  );

  return (
    <div className="space-y-5">
      <div className="rounded-md border border-[var(--line)] bg-[var(--paper-soft)]/70 px-3.5 py-2.5 text-sm text-[var(--ink-soft)]">
        Аккаунт:{" "}
        <span className="font-semibold text-[var(--ink)]">{email}</span>
      </div>

      <form action={action} className="space-y-4">
        <div>
          <label
            htmlFor="totp-code"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink-soft)]"
          >
            Код из приложения или резервный код
          </label>
          <input
            id="totp-code"
            name="code"
            type="text"
            inputMode="text"
            autoComplete="one-time-code"
            autoFocus
            required
            placeholder="000 000 или XXXX-XXXX"
            className="w-full rounded-md border border-[var(--line)] bg-white px-3 py-2.5 font-mono text-base tracking-[0.16em] text-[var(--ink)] outline-none ring-[var(--accent)] focus:ring-2"
          />
          <p className="mt-1.5 text-xs text-[var(--ink-soft)]">
            Откройте Яндекс Ключ, Google Authenticator или 2FAS и введите 6
            цифр. Если телефона нет под рукой — подойдёт одноразовый резервный
            код.
          </p>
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
          {pending ? "Проверяем…" : "Подтвердить вход"}
        </SubmitButton>
      </form>

      <form action={cancelPlatformTwoFactor}>
        <button
          type="submit"
          className="cursor-pointer text-sm font-medium text-[var(--ink-soft)] hover:text-[var(--ink)] hover:underline"
        >
          ← Вернуться ко входу
        </button>
      </form>
    </div>
  );
}
