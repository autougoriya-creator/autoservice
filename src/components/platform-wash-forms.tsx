"use client";

import { useActionState } from "react";
import {
  archiveWash,
  deleteArchivedWash,
  deleteWashNow,
  resendOwnerInvite,
  restoreWash,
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
      {state.invitePreviewUrl ? (
        <p className="break-all text-xs text-[var(--ink)]">
          Ссылка:{" "}
          <a
            href={state.invitePreviewUrl}
            className="font-semibold text-[var(--accent)]"
          >
            {state.invitePreviewUrl}
          </a>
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

export function OwnerInviteForm({
  orgId,
  userId,
}: {
  orgId: string;
  userId: string;
}) {
  const [state, action] = useActionState(resendOwnerInvite, initial);
  return (
    <form action={action} className="space-y-2" autoComplete="off">
      <input type="hidden" name="orgId" value={orgId} />
      <input type="hidden" name="userId" value={userId} />
      <p className="text-xs text-[var(--ink-soft)]">
        Пароль задаёт владелец по ссылке из письма.
      </p>
      <SubmitButton variant="ghost" className="!w-auto px-4 py-2 text-xs">
        Отправить приглашение снова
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

export function ArchiveWashForm({
  orgId,
  orgName,
  compact = false,
}: {
  orgId: string;
  orgName: string;
  compact?: boolean;
}) {
  const [state, action] = useActionState(archiveWash, initial);
  return (
    <form
      action={action}
      className="space-y-2"
      onSubmit={(e) => {
        if (
          !window.confirm(
            `Отправить «${orgName}» в архив? Вход для мойки закроется.`,
          )
        ) {
          e.preventDefault();
        }
      }}
    >
      <input type="hidden" name="orgId" value={orgId} />
      <SubmitButton
        variant="ghost"
        className={`!w-auto ${compact ? "px-3 py-1.5" : "px-4 py-2"} text-xs`}
      >
        В архив
      </SubmitButton>
      <Feedback state={state} />
    </form>
  );
}

export function RestoreWashForm({
  orgId,
  compact = false,
}: {
  orgId: string;
  compact?: boolean;
}) {
  const [state, action] = useActionState(restoreWash, initial);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="orgId" value={orgId} />
      <SubmitButton
        variant="ghost"
        className={`!w-auto ${compact ? "px-3 py-1.5" : "px-4 py-2"} text-xs`}
      >
        Вернуть из архива
      </SubmitButton>
      <Feedback state={state} />
    </form>
  );
}

export function DeleteWashForm({
  orgId,
  slug,
}: {
  orgId: string;
  slug: string;
}) {
  const [state, action] = useActionState(deleteArchivedWash, initial);
  return (
    <form
      action={action}
      className="space-y-2"
      autoComplete="off"
      onSubmit={(e) => {
        if (
          !window.confirm(
            `Удалить мойку «${slug}» навсегда? Все данные будут стёрты безвозвратно.`,
          )
        ) {
          e.preventDefault();
        }
      }}
    >
      <input type="hidden" name="orgId" value={orgId} />
      <label className="block text-xs font-semibold text-[var(--ink-soft)]">
        Для удаления введите slug: {slug}
        <input
          name="confirmSlug"
          required
          autoComplete="off"
          className={`${fieldClass} mt-1 font-mono`}
        />
      </label>
      <SubmitButton variant="dark" className="!w-auto px-4 py-2 text-xs">
        Удалить навсегда
      </SubmitButton>
      <Feedback state={state} />
    </form>
  );
}

/** Сразу, без года в архиве (для разработки). demo/_platform не показывать. */
export function DeleteWashNowForm({
  orgId,
  orgName,
  compact = false,
}: {
  orgId: string;
  orgName: string;
  compact?: boolean;
}) {
  const [state, action] = useActionState(deleteWashNow, initial);
  return (
    <form
      action={action}
      className="space-y-2"
      onSubmit={(e) => {
        if (
          !window.confirm(
            `Удалить безвозвратно мойку «${orgName}»? Все данные будут стёрты сразу, без архива.`,
          )
        ) {
          e.preventDefault();
        }
      }}
    >
      <input type="hidden" name="orgId" value={orgId} />
      <SubmitButton
        variant="dark"
        className={`!w-auto ${compact ? "px-3 py-1.5" : "px-4 py-2"} text-xs`}
      >
        Удалить мойку
      </SubmitButton>
      <Feedback state={state} />
    </form>
  );
}
