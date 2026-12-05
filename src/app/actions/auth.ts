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
export type ForgotState = { error: string | null; ok?: string | null };
export type SetPasswordState = { error: string | null };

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

    if (!user || user.memberships.length === 0) {
      consumeRateLimit(acctKey, LOGIN_ACCOUNT_LIMIT);
      await recordAudit({
        action: "auth.login.failed",
        ip,
        meta: { reason: "bad_credentials", email },
      });
      return { error: "Неверный логин или пароль." };
    }

    if (!user.passwordHash) {
      return {
        error:
          "Пароль ещё не задан. Откройте ссылку из письма-приглашения.",
      };
    }

    if (!verifyPassword(password, user.passwordHash)) {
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

    await recordAudit({
      action: "email.reset_requested",
      meta: { email },
      targetType: "email",
      targetId: email,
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
