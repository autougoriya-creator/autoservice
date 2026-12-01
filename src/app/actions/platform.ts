"use server";

import { redirect } from "next/navigation";
import { unstable_rethrow } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import {
  addMonths,
  BILLING_PLAN_MONTHS,
  isBillingPlan,
  type BillingPlan,
} from "@/lib/billing";
import { hashPassword } from "@/lib/password";
import { seedWashStarter } from "@/lib/org-starter";
import { isValidWashSlug, normalizeWashSlug } from "@/lib/slug";
import { prisma } from "@/lib/prisma";

export type PlatformState = { error: string | null; ok?: string | null };

export async function createWashOrganization(
  _prev: PlatformState,
  formData: FormData,
): Promise<PlatformState> {
  try {
    await requireSession(["PLATFORM_ADMIN"]);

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

    await prisma.$transaction(async (tx) => {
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
    await requireSession(["PLATFORM_ADMIN"]);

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

    revalidatePath("/platform");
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
