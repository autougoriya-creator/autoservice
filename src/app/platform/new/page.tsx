"use client";

import { useActionState, useState } from "react";
import {
  createWashOrganization,
  type PlatformState,
} from "@/app/actions/platform";
import { SubmitButton } from "@/components/ui";

const initial: PlatformState = { error: null };

const fieldClass =
  "w-full rounded-md border border-[var(--line)] bg-white px-3 py-2.5 text-sm text-[var(--ink)] outline-none ring-[var(--accent)] focus:ring-2";

/** Клиентский транслит RU→латиница (зеркалит lib/slug). */
const RU_TO_LAT: Record<string, string> = {
  а: "a",
  б: "b",
  в: "v",
  г: "g",
  д: "d",
  е: "e",
  ё: "e",
  ж: "zh",
  з: "z",
  и: "i",
  й: "y",
  к: "k",
  л: "l",
  м: "m",
  н: "n",
  о: "o",
  п: "p",
  р: "r",
  с: "s",
  т: "t",
  у: "u",
  ф: "f",
  х: "h",
  ц: "ts",
  ч: "ch",
  ш: "sh",
  щ: "sch",
  ъ: "",
  ы: "y",
  ь: "",
  э: "e",
  ю: "yu",
  я: "ya",
};

function slugifyName(name: string): string {
  const lower = name.trim().toLowerCase();
  let out = "";
  for (const ch of lower) {
    if (RU_TO_LAT[ch] !== undefined) out += RU_TO_LAT[ch];
    else if (/[a-z0-9]/.test(ch)) out += ch;
    else if (/[\s_/.,—–-]+/.test(ch) || ch === "«" || ch === "»" || ch === '"')
      out += "-";
  }
  return out
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 32)
    .replace(/-$/g, "");
}

export default function PlatformNewWashPage() {
  const [state, action, pending] = useActionState(
    createWashOrganization,
    initial,
  );
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">
          Платформа
        </p>
        <h1 className="brand-mark mt-2 text-3xl text-[var(--ink)]">
          Новая мойка
        </h1>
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
            value={name}
            onChange={(e) => {
              const v = e.target.value;
              setName(v);
              if (!slugTouched) setSlug(slugifyName(v));
            }}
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
            value={slug}
            onChange={(e) => {
              setSlugTouched(true);
              setSlug(e.target.value.toLowerCase());
            }}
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
