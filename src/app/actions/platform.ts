"use server";

import { redirect } from "next/navigation";
import { unstable_rethrow } from "next/navigation";
import { revalidatePath } from "next/cache";
import { recordAudit } from "@/lib/audit";
import { PLATFORM_ORG_SLUG, requireSession } from "@/lib/auth";
import {
  addMonths,
  BILLING_PLAN_MONTHS,
  isBillingPlan,
  type BillingPlan,
} from "@/lib/billing";
import { hashPassword } from "@/lib/password";
import { seedWashStarter } from "@/lib/org-starter";
import { isValidWashSlug, normalizeWashSlug } from "@/lib/slug";
import {
  PROTECTED_WASH_SLUGS,
  archiveDeleteAfter,
  canDeleteArchived,
  deleteOrganizationCascade,
  deleteOrphanUsers,
} from "@/lib/org-archive";
import { prisma } from "@/lib/prisma";

export type PlatformState = { error: string | null; ok?: string | null };

export async function createWashOrganization(
  _prev: PlatformState,
  formData: FormData,
): Promise<PlatformState> {
  try {
    const session = await requireSession(["PLATFORM_ADMIN"]);

    const name = String(formData.get("name") ?? "").trim();
    const slug = normalizeWashSlug(String(formData.get("slug") ?? ""));
    const ownerName = String(formData.get("ownerName") ?? "").trim();
    const ownerEmail = String(formData.get("ownerEmail") ?? "")
      .trim()
      .toLowerCase();
    const ownerPassword = String(formData.get("ownerPassword") ?? "");
    const trialDaysRaw = String(formData.get("trialDays") ?? "14");
    const trialDays = trialDaysRaw === "30" ? 30 : 14;

    if (name.length < 2) {
      return { error: "Укажите название мойки." };
    }
    if (!isValidWashSlug(slug)) {
      return {
        error:
          "Slug: латиница/цифры/дефис, 2–32 символа. Нельзя: demo, www, api, app и служебные.",
      };
    }
    if (ownerName.length < 2) {
      return { error: "Укажите имя владельца." };
    }
    if (!ownerEmail.includes("@")) {
      return { error: "Укажите email владельца." };
    }
    if (ownerPassword.length < 8) {
      return { error: "Пароль владельца не короче 8 символов." };
    }

    const slugTaken = await prisma.organization.findUnique({ where: { slug } });
    if (slugTaken) {
      return { error: `Slug «${slug}» уже занят.` };
    }

    const emailTaken = await prisma.user.findUnique({
      where: { email: ownerEmail },
    });
    if (emailTaken) {
      return { error: `Email «${ownerEmail}» уже есть в системе.` };
    }

    const trialEndsAt = new Date();
    trialEndsAt.setDate(trialEndsAt.getDate() + trialDays);
    trialEndsAt.setHours(23, 59, 59, 999);

    const passwordHash = hashPassword(ownerPassword);

    const createdOrg = await prisma.$transaction(async (tx) => {
      const org = await tx.organization.create({
        data: {
          name,
          slug,
          workOrderSeq: 0,
          adminUpsellBonusPercent: 0,
          // Боевая мойка стартует без доп. модулей — владелец включает в «Учёт».
          featureStaffPayroll: false,
          featureClientLoyalty: false,
          featureWarehouse: false,
          featureAdminUpsellBonus: false,
          clientLoyaltyEarnPercent: 5,
          trialEndsAt,
          paidUntil: null,
          billingPlan: null,
        },
      });

      const owner = await tx.user.create({
        data: {
          email: ownerEmail,
          name: ownerName,
          passwordHash,
        },
      });

      await tx.membership.create({
        data: {
          organizationId: org.id,
          userId: owner.id,
          role: "OWNER",
        },
      });

      // Каркас: пост + классы + базовый прайс. Staff/клиентов/записи — владелец.
      await seedWashStarter(tx, org.id);
      return org;
    });

    await recordAudit({
      action: "platform.wash.created",
      organizationId: createdOrg.id,
      actor: {
        id: session.id,
        email: session.email,
        role: session.membership.role,
      },
      targetType: "Organization",
      targetId: createdOrg.id,
      meta: { slug, name, ownerEmail, trialDays },
    });

    redirect(`/platform?created=${encodeURIComponent(slug)}`);
  } catch (error) {
    unstable_rethrow(error);
    console.error("createWashOrganization", error);
    return { error: "Не удалось создать мойку." };
  }
}

/** Ручная фиксация оплаты (пока без эквайринга). */
export async function markWashPaid(
  _prev: PlatformState,
  formData: FormData,
): Promise<PlatformState> {
  try {
    const session = await requireSession(["PLATFORM_ADMIN"]);

    const orgId = String(formData.get("orgId") ?? "");
    const planRaw = String(formData.get("plan") ?? "");
    if (!orgId || !isBillingPlan(planRaw)) {
      return { error: "Выберите мойку и пакет оплаты." };
    }
    const plan: BillingPlan = planRaw;

    const org = await prisma.organization.findUnique({ where: { id: orgId } });
    if (!org || org.slug === "_platform") {
      return { error: "Мойка не найдена." };
    }
    if (org.archivedAt) {
      return { error: "Мойка в архиве — сначала верните её из архива." };
    }

    const now = new Date();
    const base =
      org.paidUntil && org.paidUntil.getTime() > now.getTime()
        ? org.paidUntil
        : now;
    const paidUntil = addMonths(base, BILLING_PLAN_MONTHS[plan]);

    await prisma.organization.update({
      where: { id: org.id },
      data: {
        paidUntil,
        billingPlan: plan,
      },
    });

    await recordAudit({
      action: "platform.wash.paid",
      organizationId: org.id,
      actor: {
        id: session.id,
        email: session.email,
        role: session.membership.role,
      },
      targetType: "Organization",
      targetId: org.id,
      meta: { slug: org.slug, plan, paidUntil: paidUntil.toISOString() },
    });

    revalidateWash(org.id);
    return {
      error: null,
      ok: `${org.name}: оплачено до ${paidUntil.toLocaleDateString("ru-RU")} (${plan})`,
    };
  } catch (error) {
    unstable_rethrow(error);
    console.error("markWashPaid", error);
    return { error: "Не удалось отметить оплату." };
  }
}

async function loadWash(orgId: string) {
  if (!orgId) return null;
  const org = await prisma.organization.findUnique({ where: { id: orgId } });
  if (!org || org.slug === PLATFORM_ORG_SLUG) return null;
  return org;
}

async function loadWashOwner(orgId: string, userId: string) {
  if (!userId) return null;
  return prisma.membership.findFirst({
    where: { organizationId: orgId, userId, role: "OWNER" },
    include: { user: true },
  });
}

function revalidateWash(orgId: string) {
  revalidatePath("/platform");
  revalidatePath(`/platform/${orgId}`);
}

export async function updateWashOwnerName(
  _prev: PlatformState,
  formData: FormData,
): Promise<PlatformState> {
  try {
    await requireSession(["PLATFORM_ADMIN"]);
    const orgId = String(formData.get("orgId") ?? "");
    const userId = String(formData.get("userId") ?? "");
    const name = String(formData.get("name") ?? "").trim();
    if (name.length < 2) return { error: "Имя не короче 2 символов." };

    const org = await loadWash(orgId);
    const owner = org ? await loadWashOwner(org.id, userId) : null;
    if (!org || !owner) return { error: "Владелец не найден." };

    await prisma.user.update({ where: { id: owner.userId }, data: { name } });
    revalidateWash(org.id);
    return { error: null, ok: "Имя владельца обновлено." };
  } catch (error) {
    unstable_rethrow(error);
    console.error("updateWashOwnerName", error);
    return { error: "Не удалось сменить имя." };
  }
}

export async function setWashOwnerPassword(
  _prev: PlatformState,
  formData: FormData,
): Promise<PlatformState> {
  try {
    const session = await requireSession(["PLATFORM_ADMIN"]);
    const orgId = String(formData.get("orgId") ?? "");
    const userId = String(formData.get("userId") ?? "");
    const password = String(formData.get("password") ?? "");
    if (password.length < 8) {
      return { error: "Пароль не короче 8 символов." };
    }

    const org = await loadWash(orgId);
    const owner = org ? await loadWashOwner(org.id, userId) : null;
    if (!org || !owner) return { error: "Владелец не найден." };

    await prisma.user.update({
      where: { id: owner.userId },
      data: {
        passwordHash: hashPassword(password),
        sessionVersion: { increment: 1 },
      },
    });
    await recordAudit({
      action: "platform.wash.owner_password_set",
      organizationId: org.id,
      actor: {
        id: session.id,
        email: session.email,
        role: session.membership.role,
      },
      targetType: "User",
      targetId: owner.userId,
      meta: { ownerEmail: owner.user.email, slug: org.slug },
    });
    revalidateWash(org.id);
    return {
      error: null,
      ok: `Новый пароль задан для ${owner.user.email} (старые сессии сброшены). Передайте его владельцу.`,
    };
  } catch (error) {
    unstable_rethrow(error);
    console.error("setWashOwnerPassword", error);
    return { error: "Не удалось задать пароль." };
  }
}

/** mode=set: N дней от сегодня; mode=extend: +N дней к текущему концу trial (или от сегодня). */
export async function setWashTrial(
  _prev: PlatformState,
  formData: FormData,
): Promise<PlatformState> {
  try {
    const session = await requireSession(["PLATFORM_ADMIN"]);
    const orgId = String(formData.get("orgId") ?? "");
    const choice = String(formData.get("trial") ?? "");
    const [mode, daysRaw] = choice.split(":");
    const days = Number(daysRaw);
    if (
      (mode !== "set" && mode !== "extend") ||
      !Number.isInteger(days) ||
      days < 1 ||
      days > 365
    ) {
      return { error: "Выберите вариант пробного периода." };
    }

    const org = await loadWash(orgId);
    if (!org) return { error: "Мойка не найдена." };
    if (org.slug === "demo") {
      return { error: "У витрины demo пробный период не задаётся." };
    }
    if (org.archivedAt) {
      return { error: "Мойка в архиве — сначала верните её из архива." };
    }

    const now = new Date();
    const base =
      mode === "extend" &&
      org.trialEndsAt &&
      org.trialEndsAt.getTime() > now.getTime()
        ? org.trialEndsAt
        : now;
    const trialEndsAt = new Date(base);
    trialEndsAt.setDate(trialEndsAt.getDate() + days);
    trialEndsAt.setHours(23, 59, 59, 999);

    await prisma.organization.update({
      where: { id: org.id },
      data: { trialEndsAt },
    });
    await recordAudit({
      action: "platform.wash.trial_updated",
      organizationId: org.id,
      actor: {
        id: session.id,
        email: session.email,
        role: session.membership.role,
      },
      targetType: "Organization",
      targetId: org.id,
      meta: { slug: org.slug, mode, days, trialEndsAt: trialEndsAt.toISOString() },
    });
    revalidateWash(org.id);
    return {
      error: null,
      ok: `Пробный период до ${trialEndsAt.toLocaleDateString("ru-RU")}.`,
    };
  } catch (error) {
    unstable_rethrow(error);
    console.error("setWashTrial", error);
    return { error: "Не удалось изменить пробный период." };
  }
}

export async function archiveWash(
  _prev: PlatformState,
  formData: FormData,
): Promise<PlatformState> {
  try {
    const session = await requireSession(["PLATFORM_ADMIN"]);
    const org = await loadWash(String(formData.get("orgId") ?? ""));
    if (!org) return { error: "Мойка не найдена." };
    if (PROTECTED_WASH_SLUGS.has(org.slug)) {
      return { error: "Эту мойку нельзя отправить в архив." };
    }
    if (org.archivedAt) return { error: "Мойка уже в архиве." };

    await prisma.organization.update({
      where: { id: org.id },
      data: { archivedAt: new Date() },
    });
    await recordAudit({
      action: "platform.wash.archived",
      organizationId: org.id,
      actor: {
        id: session.id,
        email: session.email,
        role: session.membership.role,
      },
      targetType: "Organization",
      targetId: org.id,
      meta: { slug: org.slug, name: org.name },
    });
    revalidateWash(org.id);
    return { error: null, ok: `«${org.name}» отправлена в архив.` };
  } catch (error) {
    unstable_rethrow(error);
    console.error("archiveWash", error);
    return { error: "Не удалось отправить в архив." };
  }
}

export async function restoreWash(
  _prev: PlatformState,
  formData: FormData,
): Promise<PlatformState> {
  try {
    const session = await requireSession(["PLATFORM_ADMIN"]);
    const org = await loadWash(String(formData.get("orgId") ?? ""));
    if (!org) return { error: "Мойка не найдена." };
    if (!org.archivedAt) return { error: "Мойка не в архиве." };

    await prisma.organization.update({
      where: { id: org.id },
      data: { archivedAt: null },
    });
    await recordAudit({
      action: "platform.wash.restored",
      organizationId: org.id,
      actor: {
        id: session.id,
        email: session.email,
        role: session.membership.role,
      },
      targetType: "Organization",
      targetId: org.id,
      meta: { slug: org.slug, name: org.name },
    });
    revalidateWash(org.id);
    return { error: null, ok: `«${org.name}» возвращена из архива.` };
  } catch (error) {
    unstable_rethrow(error);
    console.error("restoreWash", error);
    return { error: "Не удалось вернуть из архива." };
  }
}

/** Только архивные и только после года в архиве; подтверждение — ввод slug. */
export async function deleteArchivedWash(
  _prev: PlatformState,
  formData: FormData,
): Promise<PlatformState> {
  try {
    const session = await requireSession(["PLATFORM_ADMIN"]);
    const org = await loadWash(String(formData.get("orgId") ?? ""));
    if (!org) return { error: "Мойка не найдена." };
    if (PROTECTED_WASH_SLUGS.has(org.slug)) {
      return { error: "Эту мойку нельзя удалить." };
    }
    if (!org.archivedAt) {
      return { error: "Удалить можно только мойку из архива." };
    }
    if (!canDeleteArchived(org.archivedAt)) {
      return {
        error: `Удаление доступно с ${archiveDeleteAfter(org.archivedAt).toLocaleDateString("ru-RU")}.`,
      };
    }
    const confirm = String(formData.get("confirmSlug") ?? "")
      .trim()
      .toLowerCase();
    if (confirm !== org.slug) {
      return { error: "Введите slug мойки для подтверждения." };
    }

    const userIds = await prisma.$transaction((tx) =>
      deleteOrganizationCascade(tx, org.id),
    );
    await deleteOrphanUsers(prisma, userIds);
    await recordAudit({
      action: "platform.wash.deleted",
      organizationId: org.id,
      actor: {
        id: session.id,
        email: session.email,
        role: session.membership.role,
      },
      targetType: "Organization",
      targetId: org.id,
      meta: { slug: org.slug, name: org.name },
    });
  } catch (error) {
    unstable_rethrow(error);
    console.error("deleteArchivedWash", error);
    return { error: "Не удалось удалить мойку." };
  }
  revalidatePath("/platform");
  redirect("/platform?tab=archive&deleted=1");
}
