import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Role } from "@prisma/client";
import { prisma } from "./prisma";
import {
  SESSION_TTL_SEC,
  TWO_FACTOR_TTL_SEC,
  signSessionToken,
  signTwoFactorToken,
  verifySessionToken,
  verifyTwoFactorToken,
} from "./session-token";

export const AUTH_COOKIE = "washcore_session";
export const LEGACY_AUTH_COOKIE = "autoservice_demo_user";
export const TWO_FACTOR_COOKIE = "washcore_2fa_pending";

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

export async function setSessionCookie(
  userId: string,
  sessionVersion: number,
): Promise<void> {
  const token = signSessionToken(userId, sessionVersion);
  const jar = await cookies();
  jar.delete(LEGACY_AUTH_COOKIE);
  jar.delete(TWO_FACTOR_COOKIE);
  jar.set(AUTH_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_TTL_SEC,
  });
}

export async function setTwoFactorCookie(
  userId: string,
  sessionVersion: number,
): Promise<void> {
  const token = signTwoFactorToken(userId, sessionVersion);
  const jar = await cookies();
  jar.delete(AUTH_COOKIE);
  jar.delete(LEGACY_AUTH_COOKIE);
  jar.set(TWO_FACTOR_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: TWO_FACTOR_TTL_SEC,
  });
}

export async function clearSessionCookies(): Promise<void> {
  const jar = await cookies();
  jar.delete(AUTH_COOKIE);
  jar.delete(LEGACY_AUTH_COOKIE);
  jar.delete(TWO_FACTOR_COOKIE);
}

export async function clearTwoFactorCookie(): Promise<void> {
  const jar = await cookies();
  jar.delete(TWO_FACTOR_COOKIE);
}

export async function getPendingTwoFactorUser() {
  const jar = await cookies();
  const payload = verifyTwoFactorToken(jar.get(TWO_FACTOR_COOKIE)?.value);
  if (!payload) return null;

  const user = await prisma.user.findUnique({
    where: { id: payload.uid },
    include: {
      memberships: {
        include: { organization: true },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  if (!user) return null;
  if (user.sessionVersion !== payload.sv) return null;
  if (!user.totpEnabledAt || !user.totpSecretEnc) return null;

  const platformMembership = user.memberships.find(
    (m) => m.role === "PLATFORM_ADMIN" && m.organization.archivedAt == null,
  );
  if (!platformMembership) return null;

  return { user, membership: platformMembership };
}

export async function getSession(): Promise<SessionUser | null> {
  const jar = await cookies();
  const payload = verifySessionToken(jar.get(AUTH_COOKIE)?.value);
  if (!payload) return null;

  const user = await prisma.user.findUnique({
    where: { id: payload.uid },
    include: {
      memberships: {
        include: { organization: true },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (!user) return null;
  if (user.sessionVersion !== payload.sv) return null;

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
