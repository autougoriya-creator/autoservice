import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Role } from "@prisma/client";
import { prisma } from "./prisma";

export const AUTH_COOKIE = "autoservice_demo_user";

export type SessionUser = {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  sessionVersion: number;
  membership: {
    id: string;
    role: Role;
    organization: {
      id: string;
      name: string;
      slug: string;
    };
  };
};

/** Cookie: `{userId}.{sessionVersion}`; legacy — только userId (= version 0). */
export function encodeSessionCookie(
  userId: string,
  sessionVersion: number,
): string {
  return `${userId}.${sessionVersion}`;
}

export function parseSessionCookie(raw: string | undefined): {
  userId: string;
  sessionVersion: number;
} | null {
  if (!raw) return null;
  const dot = raw.lastIndexOf(".");
  if (dot <= 0) {
    return { userId: raw, sessionVersion: 0 };
  }
  const userId = raw.slice(0, dot);
  const ver = Number(raw.slice(dot + 1));
  if (!userId || !Number.isInteger(ver) || ver < 0) {
    return { userId: raw, sessionVersion: 0 };
  }
  return { userId, sessionVersion: ver };
}

export async function setSessionCookie(
  userId: string,
  sessionVersion: number,
) {
  const jar = await cookies();
  jar.set(AUTH_COOKIE, encodeSessionCookie(userId, sessionVersion), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 14,
  });
}

export async function clearSessionCookie() {
  const jar = await cookies();
  jar.delete(AUTH_COOKIE);
}

export async function getSession(): Promise<SessionUser | null> {
  const jar = await cookies();
  const parsed = parseSessionCookie(jar.get(AUTH_COOKIE)?.value);
  if (!parsed) return null;

  const user = await prisma.user.findUnique({
    where: { id: parsed.userId },
    include: {
      memberships: {
        include: { organization: true },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (!user) return null;
  if (user.sessionVersion !== parsed.sessionVersion) return null;

  // Мойки в архиве недоступны ни владельцу, ни сотрудникам, ни клиентам.
  const memberships = user.memberships.filter(
    (m) => m.organization.archivedAt == null,
  );
  if (memberships.length === 0) return null;

  // Админ платформы может иметь только служебную membership — берём её приоритетно.
  const membership =
    memberships.find((m) => m.role === "PLATFORM_ADMIN") ?? memberships[0];
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    phone: user.phone,
    sessionVersion: user.sessionVersion,
    membership: {
      id: membership.id,
      role: membership.role,
      organization: {
        id: membership.organization.id,
        name: membership.organization.name,
        slug: membership.organization.slug,
      },
    },
  };
}

export async function requireSession(
  allowedRoles?: Role[],
): Promise<SessionUser> {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }
  if (allowedRoles && !allowedRoles.includes(session.membership.role)) {
    redirect(homeForRole(session.membership.role));
  }
  return session;
}

export function homeForRole(role: Role): string {
  switch (role) {
    case "PLATFORM_ADMIN":
      return "/platform";
    case "OWNER":
    case "ADMIN":
      return "/owner";
    case "STAFF":
      return "/owner/my-work";
    case "CLIENT":
      return "/client";
    default:
      return "/login";
  }
}

/** Служебная org платформы (не мойка). */
export const PLATFORM_ORG_SLUG = "_platform";

export const PLATFORM_ADMIN_EMAIL = "platform@washcore.local";

/** Все демо-пользователи в seed (в т.ч. доп. мойщики для ЗП). */
export const DEMO_ACCOUNTS = [
  {
    email: "owner@demo.local",
    label: "Владелец",
    description: "Полный доступ, ЗП и экономика",
  },
  {
    email: "admin@demo.local",
    label: "Администратор",
    description: "Клиенты, стол, график, посты",
  },
  {
    email: "staff@demo.local",
    label: "Сотрудник",
    description: "Мойщик · сделка 35%",
  },
  {
    email: "washer@demo.local",
    label: "Сотрудник",
    description: "Мойщик · сделка 30%",
  },
  {
    email: "mechanic@demo.local",
    label: "Сотрудник",
    description: "Слесарь · оклад",
  },
  {
    email: "client@demo.local",
    label: "Клиент",
    description: "Личный кабинет",
  },
] as const;

/**
 * Четыре кабинета для демо-входа (порядок: владелец → админ → сотрудник → клиент).
 * Остальные staff-аккаунты seed остаются для графика/ЗП, но не на экране входа.
 */
export const DEMO_LOGIN_ACCOUNTS = [
  {
    email: "owner@demo.local",
    label: "Владелец",
    description: "Полный доступ, ЗП и экономика",
  },
  {
    email: "admin@demo.local",
    label: "Администратор",
    description: "Клиенты, стол, график, посты",
  },
  {
    email: "staff@demo.local",
    label: "Сотрудник",
    description: "Стол, свои смены и работы",
  },
  {
    email: "client@demo.local",
    label: "Клиент",
    description: "Онлайн-запись и история",
  },
] as const;
