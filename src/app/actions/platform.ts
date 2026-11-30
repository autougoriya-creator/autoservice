"use server";

import { redirect } from "next/navigation";
import { unstable_rethrow } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { hashPassword } from "@/lib/password";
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

    const passwordHash = hashPassword(ownerPassword);

    await prisma.$transaction(async (tx) => {
      const org = await tx.organization.create({
        data: {
          name,
          slug,
          workOrderSeq: 0,
          adminUpsellBonusPercent: 0,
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

      await tx.servicePost.create({
        data: {
          organizationId: org.id,
          name: "Пост 1",
          sortOrder: 1,
          workStartHour: 8,
          workEndHour: 20,
        },
      });
    });

    redirect(`/platform?created=${encodeURIComponent(slug)}`);
  } catch (error) {
    unstable_rethrow(error);
    console.error("createWashOrganization", error);
    return { error: "Не удалось создать мойку." };
  }
}
