export type BillingPlan = "monthly" | "half_year" | "year";

export type SubscriptionPhase = "showcase" | "trial" | "paid" | "expired";

export type OrgBillingFields = {
  slug: string;
  trialEndsAt: Date | null;
  paidUntil: Date | null;
  billingPlan: string | null;
};

export const BILLING_PLAN_LABEL: Record<BillingPlan, string> = {
  monthly: "1 месяц",
  half_year: "6 месяцев",
  year: "1 год",
};

export const BILLING_PLAN_MONTHS: Record<BillingPlan, number> = {
  monthly: 1,
  half_year: 6,
  year: 12,
};

function endOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
}

export function addMonths(from: Date, months: number): Date {
  const d = new Date(from);
  d.setMonth(d.getMonth() + months);
  return endOfDay(d);
}

export function subscriptionPhase(
  org: OrgBillingFields,
  now = new Date(),
): SubscriptionPhase {
  // Витрина demo — всегда открыта для показа.
  if (org.slug === "demo") return "showcase";

  if (org.paidUntil && org.paidUntil.getTime() >= now.getTime()) {
    return "paid";
  }
  if (org.trialEndsAt && org.trialEndsAt.getTime() >= now.getTime()) {
    return "trial";
  }
  // Нет дат = старые записи без биллинга → считаем expired, чтобы админ выставил период
  if (!org.trialEndsAt && !org.paidUntil) {
    return "expired";
  }
  return "expired";
}

export function subscriptionLabel(phase: SubscriptionPhase): string {
  switch (phase) {
    case "showcase":
      return "Витрина";
    case "trial":
      return "Пробный";
    case "paid":
      return "Оплачен";
    case "expired":
      return "Истёк";
  }
}

export function accessUntil(org: OrgBillingFields): Date | null {
  const phase = subscriptionPhase(org);
  if (phase === "paid") return org.paidUntil;
  if (phase === "trial") return org.trialEndsAt;
  return null;
}

export function formatRuDate(d: Date | null | undefined): string {
  if (!d) return "—";
  return new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(d);
}

export function isBillingPlan(v: string): v is BillingPlan {
  return v === "monthly" || v === "half_year" || v === "year";
}
