import { logout } from "@/app/actions/auth";
import { requireSession } from "@/lib/auth";
import {
  accessUntil,
  formatRuDate,
  subscriptionLabel,
  subscriptionPhase,
} from "@/lib/billing";
import { roleLabel } from "@/lib/format";
import { featuresFromOrg } from "@/lib/org-features";
import { prisma } from "@/lib/prisma";
import { OPS_ROLES } from "@/lib/tenant";
import { PageFrame } from "@/components/ui";
import { AppShellNav } from "@/components/shell-nav";

function navForRole(
  role: string,
  opts: { warehouse: boolean; economy: boolean; catalogPending: number },
) {
  const catalogLabel =
    opts.catalogPending > 0
      ? `Справочник авто (${opts.catalogPending})`
      : "Справочник авто";

  if (role === "OWNER") {
    const links = [
      { href: "/owner", label: "Обзор" },
      { href: "/owner/desk", label: "Рабочий стол" },
      { href: "/owner/planned", label: "План выручки" },
      ...(opts.economy
        ? [{ href: "/owner/pnl", label: "Экономика" }]
        : []),
      { href: "/owner/staff", label: "Персонал" },
      { href: "/owner/schedule", label: "График" },
      { href: "/owner/posts", label: "Посты" },
      { href: "/owner/work-orders", label: "Заказ-наряды" },
      { href: "/owner/cash", label: "Касса" },
      ...(opts.warehouse
        ? [{ href: "/owner/warehouse", label: "Склад" }]
        : []),
      { href: "/owner/clients", label: "Клиенты" },
      { href: "/owner/catalog", label: catalogLabel },
      { href: "/owner/services", label: "Услуги" },
      { href: "/owner/bookings", label: "Запись" },
      { href: "/owner/accounting", label: "Учёт" },
    ];
    return {
      brandHref: "/owner",
      title: "Кабинет владельца",
      links,
    };
  }

  if (role === "ADMIN") {
    const links = [
      { href: "/owner", label: "Обзор" },
      { href: "/owner/my-work", label: "Моя смена" },
      { href: "/owner/desk", label: "Рабочий стол" },
      { href: "/owner/schedule", label: "График" },
      { href: "/owner/posts", label: "Посты" },
      { href: "/owner/work-orders", label: "Заказ-наряды" },
      { href: "/owner/cash", label: "Касса" },
      ...(opts.warehouse
        ? [{ href: "/owner/warehouse", label: "Склад" }]
        : []),
      { href: "/owner/clients", label: "Клиенты" },
      { href: "/owner/catalog", label: catalogLabel },
      { href: "/owner/services", label: "Услуги" },
      { href: "/owner/bookings", label: "Запись" },
    ];
    return {
      brandHref: "/owner",
      title: "Кабинет администратора",
      links,
    };
  }

  // STAFF — мойщик / слесарь
  return {
    brandHref: "/owner/my-work",
    title: "Кабинет сотрудника",
    links: [
      { href: "/owner/my-work", label: "Моя смена" },
      { href: "/owner/desk", label: "Мой пост" },
      { href: "/owner/work-orders", label: "Заказ-наряды" },
      { href: "/owner/bookings", label: "Запись" },
    ],
  };
}

export default async function OwnerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireSession(OPS_ROLES);
  const org = await prisma.organization.findUnique({
    where: { id: session.membership.organization.id },
  });
  const features = org
    ? featuresFromOrg(org)
    : {
        staffPayroll: true,
        clientLoyalty: false,
        warehouse: true,
        adminUpsellBonus: true,
        adminUpsellBonusPercent: 0,
        clientLoyaltyEarnPercent: 5,
      };
  const catalogPending = await prisma.vehicle.count({
    where: {
      organizationId: session.membership.organization.id,
      modelNotInCatalog: true,
      catalogModelId: null,
    },
  });
  const nav = navForRole(session.membership.role, {
    catalogPending,
    warehouse: features.warehouse,
    economy: features.staffPayroll || features.adminUpsellBonus,
  });
  const phase = org ? subscriptionPhase(org) : null;
  const until = org ? accessUntil(org) : null;

  return (
    <div className="flex min-h-screen flex-col">
      <AppShellNav
        brandHref={nav.brandHref}
        title={nav.title}
        orgName={session.membership.organization.name}
        role={roleLabel[session.membership.role] ?? session.membership.role}
        links={nav.links}
        logoutAction={logout}
      />
      {phase && phase !== "showcase" && phase !== "paid" ? (
        <div
          className={`mx-auto w-full max-w-7xl px-4 pt-4 sm:px-6 ${
            phase === "expired" ? "text-red-800" : "text-[var(--ink)]"
          }`}
        >
          <p
            className={`rounded-md border px-4 py-3 text-sm ${
              phase === "expired"
                ? "border-red-200 bg-red-50"
                : "border-[var(--line)] bg-[var(--teal-soft)]/40"
            }`}
          >
            {phase === "trial"
              ? `Пробный период до ${formatRuDate(until)}. После — оплата у администратора WashCore.`
              : `Доступ приостановлен (${subscriptionLabel(phase)}). Свяжитесь с WashCore для оплаты.`}
          </p>
        </div>
      ) : phase === "paid" && until ? (
        <div className="mx-auto w-full max-w-7xl px-4 pt-4 sm:px-6">
          <p className="text-xs text-[var(--ink-soft)]">
            Подписка до {formatRuDate(until)}
            {org?.billingPlan ? ` · пакет ${org.billingPlan}` : ""}
          </p>
        </div>
      ) : null}
      <PageFrame>{children}</PageFrame>
    </div>
  );
}
