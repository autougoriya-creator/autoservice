"use client";

import { useActionState, useState } from "react";
import {
  submitDemoRequest,
  type DemoRequestState,
} from "@/app/actions/demo-request";
import { SubmitButton } from "@/components/ui";

const initial: DemoRequestState = { error: null };

const fieldClass =
  "w-full rounded-md border border-[var(--line)] bg-white px-3 py-2.5 text-sm text-[var(--ink)] outline-none ring-[var(--accent)] focus:ring-2";

export function DemoRequestForm() {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(submitDemoRequest, initial);

  if (state.ok) {
    return (
      <p
        role="status"
        className="max-w-md rounded-lg border border-[var(--line)] bg-white/80 px-5 py-4 text-center text-sm leading-relaxed text-[var(--ink)] sm:text-base"
      >
        Спасибо за интерес к нашему продукту — мы вам перезвоним в ближайшее
        время.
      </p>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center justify-center gap-2 rounded-md bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_10px_24px_rgba(13,148,136,0.28)] transition duration-200 hover:bg-[var(--accent-deep)]"
      >
        Запросить демо
      </button>
    );
  }

  return (
    <form
      action={action}
      className="w-full max-w-md space-y-4 rounded-lg border border-[var(--line)] bg-[rgba(255,255,255,0.72)] p-5 backdrop-blur-md sm:p-6"
    >
      <div>
        <label
          htmlFor="demo-name"
          className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink-soft)]"
        >
          Имя
        </label>
        <input
          id="demo-name"
          name="name"
          type="text"
          required
          autoComplete="name"
          maxLength={80}
          placeholder="Как к вам обращаться"
          className={fieldClass}
        />
      </div>
      <div>
        <label
          htmlFor="demo-phone"
          className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink-soft)]"
        >
          Телефон
        </label>
        <input
          id="demo-phone"
          name="phone"
          type="tel"
          inputMode="tel"
          required
          autoComplete="tel"
          placeholder="+7 ___ ___-__-__"
          className={fieldClass}
        />
      </div>
      <div>
        <label
          htmlFor="demo-email"
          className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink-soft)]"
        >
          Email
        </label>
        <input
          id="demo-email"
          name="email"
          type="email"
          required
          autoComplete="email"
          maxLength={120}
          placeholder="you@company.ru"
          className={fieldClass}
        />
      </div>

      {state.error ? (
        <p role="alert" className="text-sm text-red-700">
          {state.error}
        </p>
      ) : null}

      <SubmitButton className={pending ? "opacity-70" : ""}>
        {pending ? "Отправляем…" : "Отправить"}
      </SubmitButton>
    </form>
  );
}
