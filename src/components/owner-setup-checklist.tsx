"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";

export type SetupStep = { done: boolean; href: string; label: string };

const EVENT = "washcore:setup-checklist";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(EVENT, onChange);
  };
}

export function OwnerSetupChecklist({
  steps,
  storageKey,
}: {
  steps: SetupStep[];
  storageKey: string;
}) {
  const allDone = steps.every((s) => s.done);
  const hidden = useSyncExternalStore(
    subscribe,
    () => window.localStorage.getItem(storageKey) === "1",
    () => true,
  );

  if (allDone && hidden) return null;

  return (
    <div className="mb-8 rounded-xl border border-[var(--line)] bg-white/85 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 className="brand-mark text-lg text-[var(--ink)]">Запуск точки</h2>
        {allDone ? (
          <button
            type="button"
            className="cursor-pointer rounded-md border border-[var(--line)] bg-white/70 px-3 py-1.5 text-xs font-semibold text-[var(--ink)] hover:bg-white"
            onClick={() => {
              window.localStorage.setItem(storageKey, "1");
              window.dispatchEvent(new Event(EVENT));
            }}
          >
            Скрыть уведомление
          </button>
        ) : null}
      </div>
      <ol className="mt-4 space-y-2">
        {steps.map((step, i) => (
          <li key={step.href} className="flex items-center gap-3 text-sm">
            <span
              className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                step.done
                  ? "bg-[var(--teal-soft)] text-[var(--teal)]"
                  : "bg-[var(--paper)] text-[var(--ink-soft)]"
              }`}
            >
              {step.done ? "✓" : i + 1}
            </span>
            {step.done ? (
              <span className="text-[var(--ink-soft)] line-through">
                {step.label}
              </span>
            ) : (
              <Link
                href={step.href}
                className="font-semibold text-[var(--accent)]"
              >
                {step.label} →
              </Link>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
