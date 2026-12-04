"use client";

import { useActionState, useState } from "react";
import {
  cancelPlatformTotpSetup,
  confirmPlatformTotpSetup,
  disablePlatformTotp,
  regeneratePlatformRecoveryCodes,
  revokeOtherPlatformSessions,
  startPlatformTotpSetup,
  type PlatformSecurityState,
} from "@/app/actions/platform-security";
import { SubmitButton } from "@/components/ui";

const initialState: PlatformSecurityState = { error: null };

function FeedbackBanner({ state }: { state: PlatformSecurityState }) {
  return (
    <>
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
          className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900"
        >
          {state.ok}
        </p>
      ) : null}
    </>
  );
}

function RecoveryCodesBox({ codes }: { codes: string[] }) {
  const [copied, setCopied] = useState(false);

  async function copyAll() {
    try {
      await navigator.clipboard.writeText(codes.join("\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // В среде без буфера обмена пользователь скопирует коды вручную.
    }
  }

  return (
    <div className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-amber-950">
          Резервные коды — сохраните сейчас (показываются один раз)
        </p>
        <button
          type="button"
          onClick={copyAll}
          className="cursor-pointer rounded-md border border-amber-400 bg-white px-2.5 py-1 text-xs font-semibold text-amber-950 hover:bg-amber-100"
        >
          {copied ? "Скопировано" : "Скопировать все"}
        </button>
      </div>
      <p className="text-xs text-amber-900">
        Каждый код одноразовый. Поможет войти в кабинет системы, если потерян
        телефон с приложением-аутентификатором.
      </p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {codes.map((code) => (
          <code
            key={code}
            className="rounded border border-amber-200 bg-white px-2.5 py-1.5 text-center font-mono text-sm font-semibold text-[var(--ink)]"
          >
            {code}
          </code>
        ))}
      </div>
    </div>
  );
}

export function PlatformTotpSection({
  isEnabled,
  hasPending,
  qrDataUrl,
  manualSecret,
  recoveryLeft,
}: {
  isEnabled: boolean;
  hasPending: boolean;
  qrDataUrl: string | null;
  manualSecret: string | null;
  recoveryLeft: number;
}) {
  const [startState, startAction, startPending] = useActionState(
    startPlatformTotpSetup,
    initialState,
  );
  const [confirmState, confirmAction, confirmPending] = useActionState(
    confirmPlatformTotpSetup,
    initialState,
  );
  const [cancelState, cancelAction, cancelPending] = useActionState(
    cancelPlatformTotpSetup,
    initialState,
  );
  const [regenState, regenAction, regenPending] = useActionState(
    regeneratePlatformRecoveryCodes,
    initialState,
  );
  const [disableState, disableAction, disablePending] = useActionState(
    disablePlatformTotp,
    initialState,
  );

  // Держим свежевыданные коды на экране даже после revalidatePath, когда isEnabled переключился на true.
  const latestRecoveryCodes =
    regenState.recoveryCodes && regenState.recoveryCodes.length > 0
      ? regenState.recoveryCodes
      : confirmState.recoveryCodes && confirmState.recoveryCodes.length > 0
        ? confirmState.recoveryCodes
        : null;

  if (!isEnabled) {
    if (!hasPending) {
      return (
        <div className="space-y-4">
          <p className="text-sm text-[var(--ink-soft)]">
            Защита по одноразовому коду (TOTP) работает с любым приложением:
            Яндекс Ключ, Google Authenticator, 2FAS, 1Password. Действует только
            для администратора портала.
          </p>
          <FeedbackBanner state={startState} />
          <FeedbackBanner state={cancelState} />
          <FeedbackBanner state={disableState} />
          <form action={startAction}>
            <SubmitButton className={startPending ? "opacity-70" : ""}>
              {startPending ? "Готовим ключ…" : "Настроить 2FA"}
            </SubmitButton>
          </form>
        </div>
      );
    }

    return (
      <div className="space-y-5">
        <div className="grid gap-5 sm:grid-cols-[200px_1fr] sm:items-start">
          {qrDataUrl ? (
            <div className="flex flex-col items-center rounded-lg border border-[var(--line)] bg-white p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={qrDataUrl}
                alt="QR-код для приложения-аутентификатора"
                width={180}
                height={180}
                className="h-[180px] w-[180px]"
              />
            </div>
          ) : null}
          <div className="space-y-3 text-sm text-[var(--ink-soft)]">
            <p className="font-semibold text-[var(--ink)]">
              Шаг 1. Добавьте аккаунт в приложение
            </p>
            <p>
              Отсканируйте QR-код в приложении-аутентификаторе или введите ключ
              вручную:
            </p>
            {manualSecret ? (
              <code className="block break-all rounded-md border border-[var(--line)] bg-[var(--paper-soft)] px-3 py-2 font-mono text-sm font-semibold text-[var(--ink)] select-all">
                {manualSecret}
              </code>
            ) : null}
          </div>
        </div>

        <form
          action={confirmAction}
          className="space-y-4 border-t border-[var(--line)] pt-4"
        >
          <p className="text-sm font-semibold text-[var(--ink)]">
            Шаг 2. Подтвердите подключение
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="setup-totp-code"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink-soft)]"
              >
                6-значный код из приложения
              </label>
              <input
                id="setup-totp-code"
                name="code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                placeholder="000 000"
                className="w-full rounded-md border border-[var(--line)] bg-white px-3 py-2 font-mono text-sm tracking-[0.16em] text-[var(--ink)] outline-none ring-[var(--accent)] focus:ring-2"
              />
            </div>
            <div>
              <label
                htmlFor="setup-current-password"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink-soft)]"
              >
                Текущий пароль
              </label>
              <input
                id="setup-current-password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                minLength={8}
                className="w-full rounded-md border border-[var(--line)] bg-white px-3 py-2 text-sm text-[var(--ink)] outline-none ring-[var(--accent)] focus:ring-2"
              />
            </div>
          </div>

          <FeedbackBanner state={confirmState} />

          <div className="flex flex-wrap items-center gap-3">
            <SubmitButton
              className={`sm:w-auto ${confirmPending ? "opacity-70" : ""}`}
            >
              {confirmPending ? "Проверяем…" : "Включить 2FA"}
            </SubmitButton>
          </div>
        </form>

        <form action={cancelAction}>
          <button
            type="submit"
            disabled={cancelPending}
            className="cursor-pointer text-xs font-semibold text-[var(--ink-soft)] hover:text-[var(--ink)] hover:underline"
          >
            Отменить настройку
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {confirmState.ok ? <FeedbackBanner state={confirmState} /> : null}
      {latestRecoveryCodes ? (
        <RecoveryCodesBox codes={latestRecoveryCodes} />
      ) : null}

      <div className="space-y-3 rounded-lg border border-[var(--line)] bg-[var(--paper-soft)]/50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-semibold text-[var(--ink)]">
              Резервные коды
            </p>
            <p className="text-xs text-[var(--ink-soft)]">
              Осталось неиспользованных кодов:{" "}
              <span className="font-semibold text-[var(--ink)]">
                {recoveryLeft}
              </span>
            </p>
          </div>
        </div>

        <form action={regenAction} className="space-y-3 pt-1">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="regen-password"
                className="mb-1 block text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink-soft)]"
              >
                Текущий пароль
              </label>
              <input
                id="regen-password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                minLength={8}
                className="w-full rounded-md border border-[var(--line)] bg-white px-3 py-2 text-sm text-[var(--ink)] outline-none ring-[var(--accent)] focus:ring-2"
              />
            </div>
            <div>
              <label
                htmlFor="regen-code"
                className="mb-1 block text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink-soft)]"
              >
                6-значный код из приложения
              </label>
              <input
                id="regen-code"
                name="code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                placeholder="000 000"
                className="w-full rounded-md border border-[var(--line)] bg-white px-3 py-2 font-mono text-sm tracking-[0.16em] text-[var(--ink)] outline-none ring-[var(--accent)] focus:ring-2"
              />
            </div>
          </div>
          <FeedbackBanner state={regenState} />
          <SubmitButton
            variant="ghost"
            className={`sm:w-auto ${regenPending ? "opacity-70" : ""}`}
          >
            {regenPending ? "Выпускаем…" : "Выпустить новые коды"}
          </SubmitButton>
        </form>
      </div>

      <form
        action={disableAction}
        className="space-y-3 rounded-lg border border-red-200 bg-red-50/40 p-4"
      >
        <p className="text-sm font-semibold text-red-900">Отключить 2FA</p>
        <p className="text-xs text-red-800">
          Для отключения введите текущий пароль и код из приложения (или
          резервный код). После отключения старые сессии будут сброшены.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="disable-password"
              className="mb-1 block text-xs font-semibold uppercase tracking-[0.12em] text-red-900"
            >
              Пароль
            </label>
            <input
              id="disable-password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              minLength={8}
              className="w-full rounded-md border border-red-200 bg-white px-3 py-2 text-sm text-[var(--ink)] outline-none ring-red-400 focus:ring-2"
            />
          </div>
          <div>
            <label
              htmlFor="disable-code"
              className="mb-1 block text-xs font-semibold uppercase tracking-[0.12em] text-red-900"
            >
              Код 2FA или резервный
            </label>
            <input
              id="disable-code"
              name="code"
              type="text"
              autoComplete="one-time-code"
              required
              placeholder="000 000"
              className="w-full rounded-md border border-red-200 bg-white px-3 py-2 font-mono text-sm text-[var(--ink)] outline-none ring-red-400 focus:ring-2"
            />
          </div>
        </div>
        <FeedbackBanner state={disableState} />
        <button
          type="submit"
          disabled={disablePending}
          className="cursor-pointer rounded-md border border-red-300 bg-white px-4 py-2 text-sm font-semibold text-red-800 hover:bg-red-100 disabled:opacity-60"
        >
          {disablePending ? "Отключаем…" : "Отключить 2FA"}
        </button>
      </form>
    </div>
  );
}

export function PlatformRevokeSessionsForm() {
  const [state, action, pending] = useActionState(
    revokeOtherPlatformSessions,
    initialState,
  );

  return (
    <form action={action} className="space-y-3">
      <p className="text-sm text-[var(--ink-soft)]">
        Если вы входили в кабинет на другом устройстве или подозреваете утечку
        cookie, нажмите кнопку — все остальные сессии станут недействительными,
        а текущая останется активной.
      </p>
      <FeedbackBanner state={state} />
      <SubmitButton
        variant="ghost"
        className={`sm:w-auto ${pending ? "opacity-70" : ""}`}
      >
        {pending ? "Завершаем…" : "Выйти на всех других устройствах"}
      </SubmitButton>
    </form>
  );
}
