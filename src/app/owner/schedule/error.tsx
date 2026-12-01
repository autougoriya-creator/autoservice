"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function ScheduleError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("owner/schedule", error);
  }, [error]);

  return (
    <div className="mx-auto max-w-lg px-4 py-16 text-center">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">
        График
      </p>
      <h1 className="brand-mark mt-3 text-3xl text-[var(--ink)]">
        Не удалось открыть смены
      </h1>
      <p className="mt-3 text-sm text-[var(--ink-soft)]">
        Обновите страницу. Если снова ошибка — откройте «Посты», проверьте что
        есть хотя бы один пост, и зайдите в график заново.
      </p>
      {error.digest ? (
        <p className="mt-2 font-mono text-xs text-[var(--ink-soft)]">
          {error.digest}
        </p>
      ) : null}
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="inline-flex min-h-11 items-center rounded-md bg-[var(--accent)] px-5 text-sm font-semibold text-white"
        >
          Повторить
        </button>
        <Link
          href="/owner/posts"
          className="inline-flex min-h-11 items-center rounded-md border border-[var(--line)] px-5 text-sm font-semibold text-[var(--ink)]"
        >
          К постам
        </Link>
      </div>
    </div>
  );
}
