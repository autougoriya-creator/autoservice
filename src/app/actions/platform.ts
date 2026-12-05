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
import { seedWashStarter } from "@/lib/org-starter";
import { isValidWashSlug, normalizeWashSlug, slugifyWashName } from "@/lib/slug";
import {
  PROTECTED_WASH_SLUGS,
  archiveDeleteAfter,
  canDeleteArchived,
  deleteOrganizationCascade,
  deleteOrphanUsers,
} from "@/lib/org-archive";
import { sendOwnerInvite } from "@/lib/owner-invite";
import { prisma } from "@/lib/prisma";

export type PlatformState = {
  error: string | null;
  ok?: string | null;
  /** Предпросмотр invite-ссылки, если письмо ушло в outbox / для демо */
  invitePreviewUrl?: string | null;
  inviteMode?: "smtp" | "outbox" | null;
};

async function uniqueWashSlug(preferred: string): Promise<string | null> {
  const base = normalizeWashSlug(preferred) || "wash";
  const clipped = base.slice(0, 28) || "wash";
  for (let i = 0; i < 50; i++) {
    const candidate =
      i === 0 ? clipped.slice(0, 32) : `${clipped.slice(0, 28)}-${i + 1}`;
    if (!isValidWashSlug(candidate)) continue;
    const taken = await prisma.organization.findUnique({
      where: { slug: candidate },
      select: { id: true },
    });
    if (!taken) return candidate;
  }
  return null;
}

export async function createWashOrganization(
  _prev: PlatformState,
  formData: FormData,
): Promise<PlatformState> {
  try {
    const session = await requireSession(["PLATFORM_ADMIN"]);

    const name = String(formData.get("name") ?? "").trim();
    const slugRaw = String(formData.get("slug") ?? "").trim();
    const ownerName = String(formData.get("ownerName") ?? "").trim();
    const ownerEmail = String(formData.get("ownerEmail") ?? "")
      .trim()
      .toLowerCase();
    const trialDaysRaw = String(formData.get("trialDays") ?? "14");
    const trialDays = trialDaysRaw === "30" ? 30 : 14;

    if (name.length < 2) {
      return { error: "Укажите название мойки." };
    }

    let slug = normalizeWashSlug(slugRaw || slugifyWashName(name));
    if (!isValidWashSlug(slug)) {
      const auto = await uniqueWashSlug(slugifyWashName(name) || "wash");
      if (!auto) {
        return {
          error:
            "Slug: латиница/цифры/дефис, 2–32 символа. Нельзя: demo, www, api, app и служебные.",
        };
      }
      slug = auto;
    } else {
      const taken = await prisma.organization.findUnique({ where: { slug } });
      if (taken) {
        return { error: `Slug «${slug}» уже занят.` };
      }
    }

    if (ownerName.length < 2) {
      return { error: "Укажите имя владельца." };
    }
    if (!ownerEmail.includes("@")) {
      return { error: "Укажите email владельца." };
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

    const { orgId, ownerId } = await prisma.$transaction(async (tx) => {
      const org = await tx.organization.create({
        data: {
          name,
          slug,
          workOrderSeq: 0,
          adminUpsellBonusPercent: 0,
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

      // Пароль не задаём — владелец установит по invite-ссылке.
      const owner = await tx.user.create({
        data: {
          email: ownerEmail,
          name: ownerName,
          passwordHash: null,
        },
      });

      await tx.membership.create({
        data: {
          organizationId: org.id,
          userId: owner.id,
          role: "OWNER",
        },
      });

      await seedWashStarter(tx, org.id);
      return { orgId: org.id, ownerId: owner.id };
    });

    await recordAudit({
      action: "platform.wash.created",
      organizationId: orgId,
      actor: {
        id: session.id,
        email: session.email,
        role: session.membership.role,
      },
      targetType: "Organization",
      targetId: orgId,
      meta: { slug, name, ownerEmail, trialDays, invite: true },
    });

    const invite = await sendOwnerInvite({
      userId: ownerId,
      ownerName,
      ownerEmail,
      washName: name,
      washSlug: slug,
    });

    const q = new URLSearchParams({
      created: slug,
      invite: invite.mode,
    });
    if (invite.mode === "outbox" && invite.previewUrl) {
      q.set("invitePreview", invite.previewUrl);
    }
    redirect(`/platform/${orgId}?${q.toString()}`);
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

/** Повторная отправка invite (админ пароль владельцу не задаёт). */
export async function resendOwnerInvite(
  _prev: PlatformState,
  formData: FormData,
): Promise<PlatformState> {
  try {
    const session = await requireSession(["PLATFORM_ADMIN"]);
    const orgId = String(formData.get("orgId") ?? "");
    const userId = String(formData.get("userId") ?? "");

    const org = await loadWash(orgId);
    const owner = org ? await loadWashOwner(org.id, userId) : null;
    if (!org || !owner) return { error: "Владелец не найден." };

    const invite = await sendOwnerInvite({
      userId: owner.userId,
      ownerName: owner.user.name,
      ownerEmail: owner.user.email,
      washName: org.name,
      washSlug: org.slug,
    });

    await recordAudit({
      action: "platform.wash.owner_invite_resent",
      organizationId: org.id,
      actor: {
        id: session.id,
        email: session.email,
        role: session.membership.role,
      },
      targetType: "User",
      targetId: owner.userId,
      meta: { ownerEmail: owner.user.email, slug: org.slug, mode: invite.mode },
    });

    revalidateWash(org.id);
    if (invite.mode === "smtp") {
      return {
        error: null,
        ok: `Письмо отправлено на ${owner.user.email}.`,
        inviteMode: "smtp",
        invitePreviewUrl: null,
      };
    }
    return {
      error: null,
      ok: "Письмо поставлено в очередь (SMTP не настроен) — предпросмотр ссылки ниже.",
      inviteMode: "outbox",
      invitePreviewUrl: invite.previewUrl ?? null,
    };
  } catch (error) {
    unstable_rethrow(error);
    console.error("resendOwnerInvite", error);
    return { error: "Не удалось отправить приглашение." };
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

/**
 * Dev/ops: полное каскадное удаление сразу (без года в архиве).
 * demo и _platform защищены.
 */
export async function deleteWashNow(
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
      meta: { slug: org.slug, name: org.name, immediate: true },
    });
  } catch (error) {
    unstable_rethrow(error);
    console.error("deleteWashNow", error);
    return { error: "Не удалось удалить мойку." };
  }
  revalidatePath("/platform");
  redirect("/platform?deleted=1");
}
