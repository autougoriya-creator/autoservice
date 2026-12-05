"use server";

import { redirect } from "next/navigation";
import { unstable_rethrow } from "next/navigation";
import type { Role } from "@prisma/client";
import {
  clearSessionCookie,
  homeForRole,
  setSessionCookie,
} from "@/lib/auth";
import {
  consumeAuthToken,
  createAuthToken,
  findValidAuthToken,
  resetEmailRateLimited,
  resetRateLimited,
} from "@/lib/auth-token";
import { setPasswordUrl } from "@/lib/app-url";
import { resolveClientOrganization } from "@/lib/client-org";
import {
  buildPasswordResetEmail,
  sendMail,
} from "@/lib/mail";
import { phoneKey } from "@/lib/phone";
import { hashPassword, verifyPassword } from "@/lib/password";
import { prisma } from "@/lib/prisma";

export type LoginState = { error: string | null };
export type ForgotState = { error: string | null; ok?: string | null };
export type SetPasswordState = { error: string | null };

const WASH_UNAVAILABLE = "Мойка недоступна.";

const STAFF_ROLES: ReadonlySet<Role> = new Set([
  "PLATFORM_ADMIN",
  "OWNER",
  "ADMIN",
  "STAFF",
]);

export async function loginWithPassword(
  _prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  try {
    const password = String(formData.get("password") ?? "");
    const audience = String(formData.get("audience") ?? "any").trim();

    if (!password) {
      return { error: "Введите пароль." };
    }

    // Клиент: телефон + пароль в контексте мойки (tenant / ?org=).
    if (audience === "client") {
      const phoneRaw = String(formData.get("phone") ?? "");
      const key = phoneKey(phoneRaw);
      if (key.length < 10) {
        return { error: "Введите номер телефона полностью." };
      }

      const orgSlug = String(formData.get("org") ?? "") || null;
      const org = await resolveClientOrganization(orgSlug);
      if (!org) {
        const requested = orgSlug?.trim().toLowerCase();
        const archived = requested
          ? await prisma.organization.findFirst({
              where: { slug: requested, archivedAt: { not: null } },
              select: { id: true },
            })
          : null;
        if (archived) return { error: WASH_UNAVAILABLE };
        return {
          error: "Откройте ссылку своей мойки, чтобы войти.",
        };
      }

      const clients = await prisma.user.findMany({
        where: {
          phone: { not: null },
          memberships: {
            some: { role: "CLIENT", organizationId: org.id },
          },
        },
        include: {
          memberships: {
            where: { role: "CLIENT", organizationId: org.id },
            take: 1,
          },
        },
      });

      const user = clients.find((u) => u.phone && phoneKey(u.phone) === key);

      if (!user || user.memberships.length === 0) {
        return { error: "Неверный телефон или пароль." };
      }

      if (!verifyPassword(password, user.passwordHash)) {
        return { error: "Неверный телефон или пароль." };
      }

      await setSessionCookie(user.id, user.sessionVersion);
      redirect(homeForRole("CLIENT"));
    }

    // Сотрудники: email + пароль.
    const email = String(formData.get("email") ?? "")
      .trim()
      .toLowerCase();

    if (!email) {
      return { error: "Введите логин и пароль." };
    }

    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        memberships: {
          include: { organization: { select: { archivedAt: true } } },
          orderBy: { createdAt: "asc" },
        },
      },
    });

    if (!user || user.memberships.length === 0) {
      return { error: "Неверный логин или пароль." };
    }

    if (!user.passwordHash) {
      return {
        error:
          "Пароль ещё не задан. Откройте ссылку из письма-приглашения.",
      };
    }

    if (!verifyPassword(password, user.passwordHash)) {
      return { error: "Неверный логин или пароль." };
    }

    const active = user.memberships.filter(
      (m) => m.organization.archivedAt == null,
    );
    if (active.length === 0) {
      return { error: WASH_UNAVAILABLE };
    }

    const role =
      active.find((m) => m.role === "PLATFORM_ADMIN")?.role ?? active[0].role;

    if (audience === "staff" && !STAFF_ROLES.has(role)) {
      return {
        error:
          "Это вход для сотрудников. Клиенту — ссылка вашей мойки (поддомен).",
      };
    }

    if (audience === "any" && role === "CLIENT") {
      return {
        error: "Клиенту нужен вход на поддомене мойки (телефон + пароль).",
      };
    }

    await setSessionCookie(user.id, user.sessionVersion);
    redirect(homeForRole(role));
  } catch (error) {
    unstable_rethrow(error);
    console.error("loginWithPassword", error);
    return { error: "Не удалось войти. Попробуйте ещё раз." };
  }
}

export async function logout() {
  await clearSessionCookie();
  redirect("/");
}

const FORGOT_OK =
  "Если аккаунт с таким email есть, мы отправили ссылку для сброса пароля.";

/** Запрос сброса пароля владельца/персонала (email). */
export async function requestStaffPasswordReset(
  _prev: ForgotState,
  formData: FormData,
): Promise<ForgotState> {
  try {
    const email = String(formData.get("email") ?? "")
      .trim()
      .toLowerCase();
    if (!email.includes("@")) {
      return { error: "Укажите email." };
    }

    if (await resetEmailRateLimited(email)) {
      return { error: "Слишком много попыток. Попробуйте через час." };
    }

    await prisma.auditLog.create({
      data: {
        action: "email.reset_requested",
        entityType: "email",
        entityId: email,
        meta: JSON.stringify({ email }),
      },
    });

    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        memberships: {
          where: { role: { in: ["PLATFORM_ADMIN", "OWNER", "ADMIN", "STAFF"] } },
          take: 1,
        },
      },
    });

    // Не раскрываем, есть ли аккаунт.
    if (!user || user.memberships.length === 0) {
      return { error: null, ok: FORGOT_OK };
    }

    if (await resetRateLimited(user.id)) {
      return { error: "Слишком много попыток. Попробуйте через час." };
    }

    const { rawToken } = await createAuthToken(user.id, "RESET");
    const link = setPasswordUrl(rawToken);
    const { subject, text } = buildPasswordResetEmail({
      name: user.name,
      setPasswordUrl: link,
    });

    await sendMail(
      {
        to: user.email,
        subject,
        text,
        previewUrl: link,
        meta: { purpose: "RESET" },
      },
      {
        action: "email.password_reset.queued",
        entityType: "user",
        entityId: user.id,
      },
    );

    return { error: null, ok: FORGOT_OK };
  } catch (error) {
    unstable_rethrow(error);
    console.error("requestStaffPasswordReset", error);
    return { error: "Не удалось отправить письмо. Попробуйте позже." };
  }
}

/** Установка пароля по INVITE или RESET токену. */
export async function completeSetPassword(
  _prev: SetPasswordState,
  formData: FormData,
): Promise<SetPasswordState> {
  try {
    const rawToken = String(formData.get("token") ?? "").trim();
    const password = String(formData.get("password") ?? "");
    const password2 = String(formData.get("password2") ?? "");

    if (!rawToken) {
      return { error: "Ссылка недействительна." };
    }
    if (password.length < 8) {
      return { error: "Пароль не короче 8 символов." };
    }
    if (password !== password2) {
      return { error: "Пароли не совпадают." };
    }

    const token = await findValidAuthToken(rawToken);
    if (!token) {
      return { error: "Ссылка устарела или уже использована." };
    }

    const user = await prisma.user.findUnique({
      where: { id: token.userId },
      include: {
        memberships: {
          include: { organization: { select: { archivedAt: true } } },
          orderBy: { createdAt: "asc" },
        },
      },
    });
    if (!user) {
      return { error: "Ссылка устарела или уже использована." };
    }

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: hashPassword(password),
        sessionVersion: { increment: 1 },
      },
    });

    await consumeAuthToken(token.id);

    const active = user.memberships.filter(
      (m) => m.organization.archivedAt == null,
    );
    const role =
      active.find((m) => m.role === "PLATFORM_ADMIN")?.role ??
      active[0]?.role ??
      null;

    await setSessionCookie(updated.id, updated.sessionVersion);
    redirect(role ? homeForRole(role) : "/login");
  } catch (error) {
    unstable_rethrow(error);
    console.error("completeSetPassword", error);
    return { error: "Не удалось сохранить пароль." };
  }
}
