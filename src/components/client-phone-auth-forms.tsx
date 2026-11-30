"use client";

import Link from "next/link";
import { useActionState } from "react";
import {
  completeClientPasswordReset,
  completeClientRegistration,
  confirmClientPhoneVerify,
  startClientPhoneVerify,
  type PhoneAuthState,
} from "@/app/actions/client-phone-auth";
import { SubmitButton } from "@/components/ui";

const initial: PhoneAuthState = { error: null };

function Alert({ state }: { state: PhoneAuthState }) {
  if (state.error) {
    return (
      <p
        role="alert"
        className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
      >
        {state.error}
      </p>
    );
  }
  if (state.info) {
    return (
      <p className="rounded-md border border-[var(--line)] bg-[var(--teal-soft)]/40 px-3 py-2 text-sm text-[var(--ink)]">
        {state.info}
      </p>
    );
  }
  return null;
}

const fieldClass =
  "w-full rounded-md border border-[var(--line)] bg-white px-3 py-2.5 text-sm text-[var(--ink)] outline-none ring-[var(--accent)] focus:ring-2";

export function StartPhoneVerifyForm({
  purpose,
  orgSlug,
}: {
  purpose: "REGISTER" | "RESET";
  orgSlug?: string;
}) {
  const [state, action, pending] = useActionState(startClientPhoneVerify, initial);

  if (state.challengeId) {
    return (
      <ConfirmPhoneVerifyForm
        challengeId={state.challengeId}
        channel={state.channel}
        dialNumber={state.dialNumber}
        demoCode={state.demoCode}
        phoneDisplay={state.phoneDisplay}
        info={state.info}
      />
    );
  }

  return (
    <form action={action} className="space-y-4" autoComplete="on" name={`washcore-${purpose.toLowerCase()}-start`}>
      <input type="hidden" name="purpose" value={purpose} />
      {orgSlug ? <input type="hidden" name="org" value={orgSlug} /> : null}
      <div>
        <label
          htmlFor={`${purpose}-phone`}
          className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink-soft)]"
        >
          Телефон
        </label>
        <input
          id={`${purpose}-phone`}
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="section-washcore-client tel"
          required
          placeholder="+7 900 000-00-00"
          className={fieldClass}
        />
      </div>
      <Alert state={state} />
      <SubmitButton className={pending ? "opacity-70" : ""}>
        {pending
          ? "Отправляем…"
          : purpose === "REGISTER"
            ? "Продолжить"
            : "Получить код"}
      </SubmitButton>
    </form>
  );
}

function ConfirmPhoneVerifyForm({
  challengeId,
  channel,
  dialNumber,
  demoCode,
  phoneDisplay,
  info,
}: {
  challengeId: string;
  channel?: string | null;
  dialNumber?: string | null;
  demoCode?: string | null;
  phoneDisplay?: string | null;
  info?: string | null;
}) {
  const [state, action, pending] = useActionState(confirmClientPhoneVerify, {
    error: null,
    info: info ?? null,
    challengeId,
    channel,
    dialNumber,
    demoCode,
    phoneDisplay,
  });

  const activeChallenge = state.challengeId ?? challengeId;
  const activeDial = state.dialNumber ?? dialNumber;
  const activeDemo = state.demoCode ?? demoCode;
  const showCall = Boolean(activeDial) || channel === "call" || channel === "mock";

  return (
    <form action={action} className="space-y-4" autoComplete="on">
      <input type="hidden" name="challengeId" value={activeChallenge} />
      {(state.phoneDisplay ?? phoneDisplay) ? (
        <p className="text-sm text-[var(--ink-soft)]">
          Номер:{" "}
          <span className="font-semibold text-[var(--ink)]">
            {state.phoneDisplay ?? phoneDisplay}
          </span>
        </p>
      ) : null}
      {activeDial ? (
        <p className="brand-mark text-2xl text-[var(--accent)]">{activeDial}</p>
      ) : null}
      {activeDemo ? (
        <p className="rounded-md border border-dashed border-[var(--accent)]/40 bg-white/80 px-3 py-2 text-sm text-[var(--ink)]">
          Демо-код:{" "}
          <span className="font-semibold tracking-widest">{activeDemo}</span>
        </p>
      ) : null}
      <Alert state={state} />
      <div>
        <label
          htmlFor="otp-code"
          className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink-soft)]"
        >
          Код
        </label>
        <input
          id="otp-code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="6 цифр"
          className={fieldClass}
        />
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        {showCall ? (
          <SubmitButton
            name="mode"
            value="call"
            variant="dark"
            className={pending ? "opacity-70" : ""}
          >
            {pending ? "Проверяем…" : "Я позвонил"}
          </SubmitButton>
        ) : null}
        <SubmitButton
          name="mode"
          value="code"
          className={pending ? "opacity-70" : ""}
        >
          {pending ? "Проверяем…" : "Подтвердить код"}
        </SubmitButton>
      </div>
    </form>
  );
}

export function CompleteRegistrationForm() {
  const [state, action, pending] = useActionState(
    completeClientRegistration,
    initial,
  );

  return (
    <form
      action={action}
      className="space-y-4"
      autoComplete="on"
      name="washcore-client-register-complete"
    >
      <div>
        <label
          htmlFor="reg-name"
          className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink-soft)]"
        >
          Имя
        </label>
        <input
          id="reg-name"
          name="name"
          type="text"
          autoComplete="section-washcore-client name"
          required
          minLength={2}
          className={fieldClass}
        />
      </div>
      <div>
        <label
          htmlFor="reg-password"
          className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink-soft)]"
        >
          Пароль
        </label>
        <input
          id="reg-password"
          name="password"
          type="password"
          autoComplete="section-washcore-client new-password"
          required
          minLength={8}
          className={fieldClass}
        />
      </div>
      <div>
        <label
          htmlFor="reg-password2"
          className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink-soft)]"
        >
          Повтор пароля
        </label>
        <input
          id="reg-password2"
          name="password2"
          type="password"
          autoComplete="section-washcore-client new-password"
          required
          minLength={8}
          className={fieldClass}
        />
      </div>
      <Alert state={state} />
      <SubmitButton className={pending ? "opacity-70" : ""}>
        {pending ? "Создаём…" : "Создать кабинет"}
      </SubmitButton>
      <p className="text-center text-sm text-[var(--ink-soft)]">
        Уже есть аккаунт?{" "}
        <Link href="/" className="font-semibold text-[var(--accent)]">
          Войти
        </Link>
      </p>
    </form>
  );
}

export function CompletePasswordResetForm() {
  const [state, action, pending] = useActionState(
    completeClientPasswordReset,
    initial,
  );

  return (
    <form
      action={action}
      className="space-y-4"
      autoComplete="on"
      name="washcore-client-reset-complete"
    >
      <div>
        <label
          htmlFor="reset-password"
          className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink-soft)]"
        >
          Новый пароль
        </label>
        <input
          id="reset-password"
          name="password"
          type="password"
          autoComplete="section-washcore-client new-password"
          required
          minLength={8}
          className={fieldClass}
        />
      </div>
      <div>
        <label
          htmlFor="reset-password2"
          className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink-soft)]"
        >
          Повтор пароля
        </label>
        <input
          id="reset-password2"
          name="password2"
          type="password"
          autoComplete="section-washcore-client new-password"
          required
          minLength={8}
          className={fieldClass}
        />
      </div>
      <Alert state={state} />
      <SubmitButton className={pending ? "opacity-70" : ""}>
        {pending ? "Сохраняем…" : "Сохранить и войти"}
      </SubmitButton>
    </form>
  );
}

export function ClientAuthLinks() {
  return (
    <p className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-center text-sm text-[var(--ink-soft)]">
      <Link href="/register" className="font-semibold text-[var(--accent)]">
        Зарегистрироваться
      </Link>
      <Link href="/forgot" className="font-semibold text-[var(--accent)]">
        Забыли пароль?
      </Link>
    </p>
  );
}
