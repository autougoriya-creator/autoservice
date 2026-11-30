"use client";

import { useActionState } from "react";
import {
  createWashOrganization,
  type PlatformState,
} from "@/app/actions/platform";
import { SubmitButton } from "@/components/ui";

const initial: PlatformState = { error: null };

const fieldClass =
  "w-full rounded-md border border-[var(--line)] bg-white px-3 py-2.5 text-sm text-[var(--ink)] outline-none ring-[var(--accent)] focus:ring-2";

export default function PlatformNewWashPage() {
  const [state, action, pending] = useActionState(
    createWashOrganization,
    initial,
  );

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">
          Платформа
        </p>
        <h1 className="brand-mark mt-2 text-3xl text-[var(--ink)]">
          Новая мойка
        </h1>
        <p className="mt-2 text-sm text-[var(--ink-soft)]">
          После demo: компания + slug + пробный период. Потом в списке моек —
          кнопка «Оплата» (месяц / полгода / год).
        </p>
      </div>

      <form
        action={action}
        className="space-y-4 rounded-lg border border-[var(--line)] bg-white/80 p-5 sm:p-6"
      >
        <div>
          <label
            htmlFor="name"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink-soft)]"
          >
            Название
          </label>
          <input
            id="name"
            name="name"
            required
            placeholder="Автомойка Север"
            className={fieldClass}
          />
        </div>
        <div>
          <label
            htmlFor="slug"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink-soft)]"
          >
            Поддомен (slug)
          </label>
          <input
            id="slug"
            name="slug"
            required
            placeholder="sever"
            pattern="[a-z0-9]+(-[a-z0-9]+)*"
            className={fieldClass}
          />
        </div>
        <div>
          <label
            htmlFor="trialDays"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink-soft)]"
          >
            Пробный период
          </label>
          <select
            id="trialDays"
            name="trialDays"
            className={fieldClass}
            defaultValue="14"
          >
            <option value="14">14 дней</option>
            <option value="30">30 дней</option>
          </select>
        </div>
        <div>
          <label
            htmlFor="ownerName"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink-soft)]"
          >
            Имя владельца
          </label>
          <input
            id="ownerName"
            name="ownerName"
            required
            className={fieldClass}
          />
        </div>
        <div>
          <label
            htmlFor="ownerEmail"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink-soft)]"
          >
            Email владельца
          </label>
          <input
            id="ownerEmail"
            name="ownerEmail"
            type="email"
            required
            autoComplete="off"
            className={fieldClass}
          />
        </div>
        <div>
          <label
            htmlFor="ownerPassword"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink-soft)]"
          >
            Пароль владельца
          </label>
          <input
            id="ownerPassword"
            name="ownerPassword"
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
          {pending ? "Создаём…" : "Создать мойку"}
        </SubmitButton>
      </form>
    </div>
  );
}
