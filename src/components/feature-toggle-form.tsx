"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import type { OrgFeatureKey } from "@/lib/org-features";

export function FeatureToggleForm({
  feature,
  enabled,
  title,
  description,
  action,
}: {
  feature: OrgFeatureKey;
  enabled: boolean;
  title: string;
  description: string;
  action: (formData: FormData) => Promise<void>;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <div
      className={`rounded-xl border border-[var(--line)] bg-white/85 p-5 transition ${
        pending ? "opacity-70" : ""
      }`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h2 className="brand-mark text-lg text-[var(--ink)]">{title}</h2>
          <p className="mt-2 text-sm leading-relaxed text-[var(--ink-soft)]">
            {description}
          </p>
        </div>
        <label className="relative inline-flex shrink-0 cursor-pointer items-center pt-1">
          <span className="sr-only">
            {enabled ? "Выключить" : "Включить"}: {title}
          </span>
          <input
            type="checkbox"
            className="peer sr-only"
            checked={enabled}
            disabled={pending}
            onChange={(e) => {
              const next = e.target.checked;
              const fd = new FormData();
              fd.set("feature", feature);
              fd.set("enabled", next ? "1" : "0");
              startTransition(async () => {
                await action(fd);
                router.refresh();
              });
            }}
          />
          <span
            aria-hidden
            className="h-7 w-12 rounded-full bg-[var(--line)] transition peer-checked:bg-[var(--accent)] peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--accent)]/40"
          />
          <span
            aria-hidden
            className="absolute left-0.5 top-1.5 h-6 w-6 rounded-full bg-white shadow transition peer-checked:translate-x-5"
          />
        </label>
      </div>
      <p className="mt-3 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink-soft)]">
        {enabled ? "Включено" : "Выключено"}
      </p>
    </div>
  );
}
