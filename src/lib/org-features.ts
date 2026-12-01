import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";

export type OrgFeatureKey =
  | "staffPayroll"
  | "clientLoyalty"
  | "warehouse"
  | "adminUpsellBonus";

export type OrgFeatures = {
  staffPayroll: boolean;
  clientLoyalty: boolean;
  warehouse: boolean;
  adminUpsellBonus: boolean;
  adminUpsellBonusPercent: number;
  clientLoyaltyEarnPercent: number;
};

const FEATURE_SELECT = {
  featureStaffPayroll: true,
  featureClientLoyalty: true,
  featureWarehouse: true,
  featureAdminUpsellBonus: true,
  adminUpsellBonusPercent: true,
  clientLoyaltyEarnPercent: true,
} as const;

export function featuresFromOrg(org: {
  featureStaffPayroll: boolean;
  featureClientLoyalty: boolean;
  featureWarehouse: boolean;
  featureAdminUpsellBonus: boolean;
  adminUpsellBonusPercent: number;
  clientLoyaltyEarnPercent: number;
}): OrgFeatures {
  return {
    staffPayroll: org.featureStaffPayroll,
    clientLoyalty: org.featureClientLoyalty,
    warehouse: org.featureWarehouse,
    adminUpsellBonus: org.featureAdminUpsellBonus,
    adminUpsellBonusPercent: org.adminUpsellBonusPercent,
    clientLoyaltyEarnPercent: org.clientLoyaltyEarnPercent,
  };
}

export async function getOrgFeatures(
  organizationId: string,
): Promise<OrgFeatures | null> {
  const org = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: FEATURE_SELECT,
  });
  return org ? featuresFromOrg(org) : null;
}

export async function requireOrgFeatures(
  organizationId: string,
): Promise<OrgFeatures> {
  const features = await getOrgFeatures(organizationId);
  if (!features) notFound();
  return features;
}

export function isFeatureEnabled(
  features: OrgFeatures,
  key: OrgFeatureKey,
): boolean {
  switch (key) {
    case "staffPayroll":
      return features.staffPayroll;
    case "clientLoyalty":
      return features.clientLoyalty;
    case "warehouse":
      return features.warehouse;
    case "adminUpsellBonus":
      return features.adminUpsellBonus;
  }
}

/** Редирект на настройки учёта, если модуль выключен. */
export function assertFeatureOrRedirect(
  features: OrgFeatures,
  key: OrgFeatureKey,
  fallbackHref = "/owner/accounting",
) {
  if (!isFeatureEnabled(features, key)) {
    redirect(fallbackHref);
  }
}

export const ORG_FEATURE_META: Record<
  OrgFeatureKey,
  { title: string; description: string; field: string }
> = {
  staffPayroll: {
    title: "Учёт зарплаты мойщиков",
    description:
      "Оклады и сделка %, оценка начислений в «Моя смена», ФОТ и маржа в «Экономике». Без модуля персонал и график остаются, расчёт ЗП скрыт.",
    field: "featureStaffPayroll",
  },
  clientLoyalty: {
    title: "Клиентская бонусная программа",
    description:
      "При закрытии заказ-наряда клиенту начисляется % от суммы на бонусный баланс. Баланс виден в карточке клиента и в кабинете клиента.",
    field: "featureClientLoyalty",
  },
  warehouse: {
    title: "Ведение склада",
    description:
      "Склад техжидкостей, нормы расхода на услугах, списание при закрытии ЗН и сверка остатков. Без модуля раздел «Склад» скрыт.",
    field: "featureWarehouse",
  },
  adminUpsellBonus: {
    title: "Бонусы администратору за доп. продажи",
    description:
      "Если клиент самозаписался на одну услугу, а в смену админа закрыт ЗН с допродажами — админ получает % от суммы доп. услуг. Процент задаётся ниже.",
    field: "featureAdminUpsellBonus",
  },
};
