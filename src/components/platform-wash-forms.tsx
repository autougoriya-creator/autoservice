"use client";

import { useActionState } from "react";
import {
  setWashOwnerPassword,
  setWashTrial,
  updateWashOwnerName,
  type PlatformState,
} from "@/app/actions/platform";
import { SubmitButton } from "@/components/ui";

const initial: PlatformState = { error: null };

const fieldClass =
  "w-full rounded-md border border-[var(--line)] bg-white px-3 py-2 text-sm text-[var(--ink)] outline-none ring-[var(--accent)] focus:ring-2";

function Feedback({ state }: { state: PlatformState }) {
  return (
    <>
      {state.error ? (
        <p role="alert" className="text-xs text-red-700">
          {state.error}
        </p>
      ) : null}
      {state.ok ? (
        <p role="status" className="text-xs text-[var(--accent-deep)]">
          {state.ok}
        </p>
      ) : null}
    </>
  );
}

export function OwnerNameForm({
  orgId,
  userId,
  name,
}: {
  orgId: string;
  userId: string;
  name: string;
}) {
  const [state, action] = useActionState(updateWashOwnerName, initial);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="orgId" value={orgId} />
      <input type="hidden" name="userId" value={userId} />
      <label className="block text-xs font-semibold text-[var(--ink-soft)]">
        Имя владельца
        <input
          name="name"
          defaultValue={name}
          required
          minLength={2}
          className={`${fieldClass} mt-1`}
        />
      </label>
      <SubmitButton variant="ghost" className="!w-auto px-4 py-2 text-xs">
        Сохранить имя
      </SubmitButton>
      <Feedback state={state} />
    </form>
  );
}

export function OwnerPasswordForm({
  orgId,
  userId,
}: {
  orgId: string;
  userId: string;
}) {
  const [state, action] = useActionState(setWashOwnerPassword, initial);
  return (
    <form action={action} className="space-y-2" autoComplete="off">
      <input type="hidden" name="orgId" value={orgId} />
      <input type="hidden" name="userId" value={userId} />
      <label className="block text-xs font-semibold text-[var(--ink-soft)]">
        Новый пароль (мин. 8 символов)
        <input
          name="password"
          type="text"
          required
          minLength={8}
          autoComplete="off"
          className={`${fieldClass} mt-1 font-mono`}
        />
      </label>
      <SubmitButton variant="ghost" className="!w-auto px-4 py-2 text-xs">
        Задать пароль
      </SubmitButton>
      <Feedback state={state} />
    </form>
  );
}

export function TrialForm({ orgId }: { orgId: string }) {
  const [state, action] = useActionState(setWashTrial, initial);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="orgId" value={orgId} />
      <label className="block text-xs font-semibold text-[var(--ink-soft)]">
        Пробный период
        <select
          name="trial"
          defaultValue="set:14"
          className={`${fieldClass} mt-1`}
        >
          <optgroup label="Назначить от сегодня">
            <option value="set:14">14 дней</option>
            <option value="set:30">30 дней</option>
          </optgroup>
          <optgroup label="Продлить текущий">
            <option value="extend:7">+7 дней</option>
            <option value="extend:14">+14 дней</option>
            <option value="extend:30">+30 дней</option>
          </optgroup>
        </select>
      </label>
      <SubmitButton variant="ghost" className="!w-auto px-4 py-2 text-xs">
        Применить
      </SubmitButton>
      <Feedback state={state} />
    </form>
  );
}
