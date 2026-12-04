"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { recordAudit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import {
  ORG_FEATURE_META,
  type OrgFeatureKey,
} from "@/lib/org-features";
import { orgIdOf, requireOwnerSession } from "@/lib/tenant";

function str(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function intOr(formData: FormData, key: string, fallback = 0) {
  const n = Number.parseInt(str(formData, key), 10);
  return Number.isFinite(n) ? n : fallback;
}

const FEATURE_KEYS = new Set<OrgFeatureKey>([
  "staffPayroll",
  "clientLoyalty",
  "warehouse",
  "adminUpsellBonus",
]);

function revalidateAccountingSurfaces() {
  revalidatePath("/owner");
  revalidatePath("/owner/accounting");
  revalidatePath("/owner/staff");
  revalidatePath("/owner/pnl");
  revalidatePath("/owner/my-work");
  revalidatePath("/owner/warehouse");
  revalidatePath("/owner/services");
  revalidatePath("/owner/clients");
  revalidatePath("/owner/work-orders");
  revalidatePath("/owner/desk");
  revalidatePath("/client");
}

export async function updateOrgFeatureFlag(formData: FormData) {
  const session = await requireOwnerSession();
  const organizationId = orgIdOf(session);
  const feature = str(formData, "feature") as OrgFeatureKey;
  const enabled = str(formData, "enabled") === "1";

  if (!FEATURE_KEYS.has(feature)) {
    throw new Error("Неизвестный модуль учёта");
  }

  const field = ORG_FEATURE_META[feature].field;
  await prisma.organization.update({
    where: { id: organizationId },
    data: { [field]: enabled },
  });

  await recordAudit({
    action: "accounting.feature_toggled",
    organizationId,
    actor: {
      id: session.id,
      email: session.email,
      role: session.membership.role,
    },
    targetType: "Organization",
    targetId: organizationId,
    meta: { feature, enabled },
  });

  revalidateAccountingSurfaces();
}

export async function updateAdminUpsellBonusPercent(formData: FormData) {
  const session = await requireOwnerSession();
  const organizationId = orgIdOf(session);
  const org = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { featureAdminUpsellBonus: true },
  });
  if (!org?.featureAdminUpsellBonus) {
    throw new Error("Модуль бонусов администратору выключен");
  }

  const percent = Math.max(
    0,
    Math.min(100, intOr(formData, "adminUpsellBonusPercent", 0)),
  );

  await prisma.organization.update({
    where: { id: organizationId },
    data: { adminUpsellBonusPercent: percent },
  });

  revalidateAccountingSurfaces();
  redirect("/owner/accounting");
}

export async function updateClientLoyaltyEarnPercent(formData: FormData) {
  const session = await requireOwnerSession();
  const organizationId = orgIdOf(session);
  const org = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { featureClientLoyalty: true },
  });
  if (!org?.featureClientLoyalty) {
    throw new Error("Клиентская бонусная программа выключена");
  }

  const percent = Math.max(
    0,
    Math.min(100, intOr(formData, "clientLoyaltyEarnPercent", 5)),
  );

  await prisma.organization.update({
    where: { id: organizationId },
    data: { clientLoyaltyEarnPercent: percent },
  });

  revalidateAccountingSurfaces();
  redirect("/owner/accounting");
}
