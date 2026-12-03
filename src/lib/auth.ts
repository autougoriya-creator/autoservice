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

export async function getSession(): Promise<SessionUser | null> {
  const jar = await cookies();
  const userId = jar.get(AUTH_COOKIE)?.value;
  if (!userId) return null;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      memberships: {
        include: { organization: true },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (!user) return null;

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
