"use server";

import { redirect } from "next/navigation";
import { unstable_rethrow } from "next/navigation";
import type { Role } from "@prisma/client";
import { recordAudit } from "@/lib/audit";
import {
  clearSessionCookies,
  clearTwoFactorCookie,
  getPendingTwoFactorUser,
  getSession,
  homeForRole,
  setSessionCookie,
  setTwoFactorCookie,
} from "@/lib/auth";
import { resolveClientOrganization } from "@/lib/client-org";
import { verifyPassword } from "@/lib/password";
import { phoneKey } from "@/lib/phone";
import { prisma } from "@/lib/prisma";
import {
  checkRateLimit,
  consumeRateLimit,
  formatRetryDelay,
  resetRateLimit,
} from "@/lib/rate-limit";
import { getClientIp } from "@/lib/request-ip";
import {
  decryptTotpSecret,
  verifyAndConsumeRecoveryCode,
  verifyTotpCode,
} from "@/lib/totp";

export type LoginState = { error: string | null };

const WASH_UNAVAILABLE = "Мойка недоступна.";

const STAFF_ROLES: ReadonlySet<Role> = new Set([
  "PLATFORM_ADMIN",
  "OWNER",
  "ADMIN",
  "STAFF",
]);

const LOGIN_IP_LIMIT = { limit: 15, windowMs: 15 * 60 * 1000 };
const LOGIN_ACCOUNT_LIMIT = { limit: 5, windowMs: 15 * 60 * 1000 };
const TWO_FA_IP_LIMIT = { limit: 10, windowMs: 15 * 60 * 1000 };
const TWO_FA_USER_LIMIT = { limit: 5, windowMs: 15 * 60 * 1000 };

export async function loginWithPassword(
  _prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  try {
    const ip = await getClientIp();
    const ipLimit = consumeRateLimit(`login:ip:${ip}`, LOGIN_IP_LIMIT);
    if (!ipLimit.allowed) {
      await recordAudit({
        action: "auth.login.failed",
        ip,
        meta: { reason: "rate_limited_ip" },
      });
      return {
        error: `Слишком много попыток входа. Попробуйте через ${formatRetryDelay(ipLimit.retryAfterSec)}.`,
      };
    }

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

      const acctKey = `login:client:${ip}:${org.id}:${key}`;
      const acctCheck = checkRateLimit(acctKey, LOGIN_ACCOUNT_LIMIT);
      if (!acctCheck.allowed) {
        await recordAudit({
          action: "auth.login.failed",
          organizationId: org.id,
          ip,
          meta: { reason: "rate_limited_account", audience: "client" },
        });
        return {
          error: `Слишком много неверных попыток. Попробуйте через ${formatRetryDelay(acctCheck.retryAfterSec)}.`,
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

      if (
        !user ||
        user.memberships.length === 0 ||
        !verifyPassword(password, user.passwordHash)
      ) {
        consumeRateLimit(acctKey, LOGIN_ACCOUNT_LIMIT);
        await recordAudit({
          action: "auth.login.failed",
          organizationId: org.id,
          ip,
          meta: { reason: "bad_credentials", audience: "client" },
        });
        return { error: "Неверный телефон или пароль." };
      }

      resetRateLimit(acctKey);
      await setSessionCookie(user.id, user.sessionVersion);
      await recordAudit({
        action: "auth.login.success",
        organizationId: org.id,
        actor: { id: user.id, email: user.email, role: "CLIENT" },
        ip,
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

    const acctKey = `login:staff:${ip}:${email}`;
    const acctCheck = checkRateLimit(acctKey, LOGIN_ACCOUNT_LIMIT);
    if (!acctCheck.allowed) {
      await recordAudit({
        action: "auth.login.failed",
        ip,
        meta: { reason: "rate_limited_account", email },
      });
      return {
        error: `Слишком много неверных попыток. Попробуйте через ${formatRetryDelay(acctCheck.retryAfterSec)}.`,
      };
    }

    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        memberships: {
          include: { organization: { select: { id: true, archivedAt: true } } },
          orderBy: { createdAt: "asc" },
        },
      },
    });

    if (
      !user ||
      user.memberships.length === 0 ||
      !verifyPassword(password, user.passwordHash)
    ) {
      consumeRateLimit(acctKey, LOGIN_ACCOUNT_LIMIT);
      await recordAudit({
        action: "auth.login.failed",
        ip,
        meta: { reason: "bad_credentials", email },
      });
      return { error: "Неверный логин или пароль." };
    }

    const active = user.memberships.filter(
      (m) => m.organization.archivedAt == null,
    );
    if (active.length === 0) {
      await recordAudit({
        action: "auth.login.failed",
        actor: { id: user.id, email: user.email },
        ip,
        meta: { reason: "org_archived" },
      });
      return { error: WASH_UNAVAILABLE };
    }

    const primaryMembership =
      active.find((m) => m.role === "PLATFORM_ADMIN") ?? active[0];
    const role = primaryMembership.role;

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

    resetRateLimit(acctKey);

    // 2FA — только для админа портала (PLATFORM_ADMIN).
    if (
      role === "PLATFORM_ADMIN" &&
      user.totpEnabledAt &&
      user.totpSecretEnc
    ) {
      await setTwoFactorCookie(user.id, user.sessionVersion);
      redirect("/login/2fa");
    }

    await setSessionCookie(user.id, user.sessionVersion);
    await recordAudit({
      action: "auth.login.success",
      organizationId: primaryMembership.organization.id,
      actor: { id: user.id, email: user.email, role },
      ip,
    });

    redirect(homeForRole(role));
  } catch (error) {
    unstable_rethrow(error);
    console.error("loginWithPassword", error);
    return { error: "Не удалось войти. Попробуйте ещё раз." };
  }
}

export async function verifyPlatformTwoFactor(
  _prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  try {
    const ip = await getClientIp();
    const ipLimit = consumeRateLimit(`2fa:ip:${ip}`, TWO_FA_IP_LIMIT);
    if (!ipLimit.allowed) {
      return {
        error: `Слишком много попыток. Попробуйте через ${formatRetryDelay(ipLimit.retryAfterSec)}.`,
      };
    }

    const pending = await getPendingTwoFactorUser();
    if (!pending) {
      await clearTwoFactorCookie();
      redirect("/login?staff=1");
    }

    const { user, membership } = pending;
    const userKey = `2fa:user:${user.id}`;
    const userCheck = checkRateLimit(userKey, TWO_FA_USER_LIMIT);
    if (!userCheck.allowed) {
      await clearTwoFactorCookie();
      await recordAudit({
        action: "auth.2fa.login.failed",
        organizationId: membership.organization.id,
        actor: { id: user.id, email: user.email, role: "PLATFORM_ADMIN" },
        ip,
        meta: { reason: "rate_limited" },
      });
      return {
        error: `Слишком много неверных кодов. Войдите с паролем заново через ${formatRetryDelay(userCheck.retryAfterSec)}.`,
      };
    }

    const code = String(formData.get("code") ?? "").trim();
    if (!code) {
      return { error: "Введите 6-значный код или резервный код." };
    }

    const secret = decryptTotpSecret(user.totpSecretEnc!);
    const totpResult = verifyTotpCode(secret, code, {
      lastStep: user.totpLastStep,
    });

    if (totpResult.valid) {
      await prisma.user.update({
        where: { id: user.id },
        data: { totpLastStep: totpResult.step },
      });
      resetRateLimit(userKey);
      await setSessionCookie(user.id, user.sessionVersion);
      await recordAudit({
        action: "auth.2fa.login.success",
        organizationId: membership.organization.id,
        actor: { id: user.id, email: user.email, role: "PLATFORM_ADMIN" },
        ip,
        meta: { method: "totp" },
      });
      redirect("/platform");
    }

    const recoveryResult = verifyAndConsumeRecoveryCode(
      code,
      user.totpRecoveryHashes,
    );
    if (recoveryResult.matched) {
      await prisma.user.update({
        where: { id: user.id },
        data: { totpRecoveryHashes: recoveryResult.remainingHashesJson },
      });
      resetRateLimit(userKey);
      await setSessionCookie(user.id, user.sessionVersion);
      await recordAudit({
        action: "auth.2fa.login.success",
        organizationId: membership.organization.id,
        actor: { id: user.id, email: user.email, role: "PLATFORM_ADMIN" },
        ip,
        meta: {
          method: "recovery",
          recoveryRemaining: recoveryResult.remainingCount,
        },
      });
      redirect("/platform");
    }

    const afterFail = consumeRateLimit(userKey, TWO_FA_USER_LIMIT);
    await recordAudit({
      action: "auth.2fa.login.failed",
      organizationId: membership.organization.id,
      actor: { id: user.id, email: user.email, role: "PLATFORM_ADMIN" },
      ip,
      meta: { reason: "invalid_code" },
    });

    if (!afterFail.allowed) {
      await clearTwoFactorCookie();
      return {
        error: "Превышено число попыток. Войдите с паролем заново.",
      };
    }

    return {
      error:
        "Неверный код. Проверьте время на телефоне или введите резервный код.",
    };
  } catch (error) {
    unstable_rethrow(error);
    console.error("verifyPlatformTwoFactor", error);
    return { error: "Не удалось проверить код. Попробуйте ещё раз." };
  }
}

export async function cancelPlatformTwoFactor() {
  await clearTwoFactorCookie();
  redirect("/login?staff=1");
}

export async function logout() {
  const session = await getSession();
  if (session) {
    await recordAudit({
      action: "auth.logout",
      organizationId: session.membership.organization.id,
      actor: {
        id: session.id,
        email: session.email,
        role: session.membership.role,
      },
    });
  }
  await clearSessionCookies();
  redirect("/");
}
