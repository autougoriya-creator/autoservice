"use client";

import { useActionState } from "react";
import { markWashPaid, type PlatformState } from "@/app/actions/platform";
import { SubmitButton } from "@/components/ui";

const initial: PlatformState = { error: null };

export function PlatformMarkPaidForm({
  orgId,
  orgName,
}: {
  orgId: string;
  orgName: string;
}) {
  const [state, action, pending] = useActionState(markWashPaid, initial);

  return (
    <form action={action} className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <input type="hidden" name="orgId" value={orgId} />
      <label className="sr-only" htmlFor={`plan-${orgId}`}>
        Пакет для {orgName}
      </label>
      <select
        id={`plan-${orgId}`}
        name="plan"
        required
        className="rounded-md border border-[var(--line)] bg-white px-2 py-1.5 text-xs text-[var(--ink)]"
        defaultValue="monthly"
      >
        <option value="monthly">+1 мес</option>
        <option value="half_year">+6 мес</option>
        <option value="year">+1 год</option>
      </select>
      <SubmitButton
        variant="ghost"
        className={`!w-auto px-3 py-1.5 text-xs ${pending ? "opacity-70" : ""}`}
      >
        {pending ? "…" : "Оплата"}
      </SubmitButton>
      {state.error ? (
        <span className="text-xs text-red-700">{state.error}</span>
      ) : null}
      {state.ok ? (
        <span className="text-xs text-[var(--accent-deep)]">{state.ok}</span>
      ) : null}
    </form>
  );
}
