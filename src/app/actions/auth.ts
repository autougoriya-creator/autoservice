"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { unstable_rethrow } from "next/navigation";
import type { Role } from "@prisma/client";
import {
  AUTH_COOKIE,
  DEMO_LOGIN_ACCOUNTS,
  PLATFORM_ADMIN_EMAIL,
  homeForRole,
} from "@/lib/auth";
import { resolveClientOrganization } from "@/lib/client-org";
import { phoneKey } from "@/lib/phone";
import { verifyPassword } from "@/lib/password";
import { prisma } from "@/lib/prisma";

export type LoginState = { error: string | null };

const LOGIN_EMAILS: ReadonlySet<string> = new Set(
  DEMO_LOGIN_ACCOUNTS.map((a) => a.email),
);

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
        return {
          error:
            "Откройте ссылку своей мойки (например demo.washcore.ru), чтобы войти.",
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

      const jar = await cookies();
      jar.set(AUTH_COOKIE, user.id, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
        maxAge: 60 * 60 * 24 * 14,
      });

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
        memberships: { orderBy: { createdAt: "asc" } },
      },
    });

    if (!user || user.memberships.length === 0) {
      return { error: "Неверный логин или пароль." };
    }

    if (!LOGIN_EMAILS.has(user.email) && user.email !== PLATFORM_ADMIN_EMAIL) {
      return { error: "Неверный логин или пароль." };
    }

    if (!verifyPassword(password, user.passwordHash)) {
      return { error: "Неверный логин или пароль." };
    }

    const role =
      user.memberships.find((m) => m.role === "PLATFORM_ADMIN")?.role ??
      user.memberships[0].role;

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

    const jar = await cookies();
    jar.set(AUTH_COOKIE, user.id, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 24 * 14,
    });

    redirect(homeForRole(role));
  } catch (error) {
    unstable_rethrow(error);
    console.error("loginWithPassword", error);
    return { error: "Не удалось войти. Попробуйте ещё раз." };
  }
}

export async function logout() {
  const jar = await cookies();
  jar.delete(AUTH_COOKIE);
  redirect("/");
}
