"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { unstable_rethrow } from "next/navigation";
import { recordAudit } from "@/lib/audit";
import { homeForRole, setSessionCookie } from "@/lib/auth";
import { resolveClientOrganization } from "@/lib/client-org";
import { hashPassword } from "@/lib/password";
import { phoneKey } from "@/lib/phone";
import { formatRuPhoneDisplay, toRuE164 } from "@/lib/phone-ru";
import {
  checkCallVerified,
  otpCodeHash,
  otpCodesMatch,
  startPhoneVerify,
} from "@/lib/phone-verify-provider";
import { prisma } from "@/lib/prisma";
import { consumeRateLimit, formatRetryDelay } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/request-ip";
import {
  PHONE_GRANT_TTL_SEC,
  signPhoneGrantToken,
  verifyPhoneGrantToken,
} from "@/lib/session-token";
import { getSiteContext, isDemoPhoneMockAllowed } from "@/lib/site-mode";

export type PhoneAuthState = {
  error: string | null;
  info?: string | null;
  challengeId?: string | null;
  channel?: string | null;
  dialNumber?: string | null;
  demoCode?: string | null;
  phoneDisplay?: string | null;
};

const GRANT_COOKIE = "washcore_phone_grant";
const CHALLENGE_TTL_MS = 10 * 60 * 1000;
const GRANT_TTL_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;

const PHONE_START_IP_SHORT = { limit: 5, windowMs: 15 * 60 * 1000 };
const PHONE_START_IP_HOUR = { limit: 15, windowMs: 60 * 60 * 1000 };
const PHONE_CONFIRM_IP_LIMIT = { limit: 15, windowMs: 15 * 60 * 1000 };
const MAX_PHONE_CHALLENGES_PER_HOUR = 5;

async function findClientUserInOrg(organizationId: string, key: string) {
  const users = await prisma.user.findMany({
    where: {
      phone: { not: null },
      memberships: { some: { organizationId, role: "CLIENT" } },
    },
    include: {
      memberships: { where: { organizationId, role: "CLIENT" }, take: 1 },
    },
  });
  return users.find((u) => u.phone && phoneKey(u.phone) === key) ?? null;
}

async function findCustomerInOrg(organizationId: string, key: string) {
  const customers = await prisma.customer.findMany({
    where: { organizationId },
  });
  return customers.find((c) => phoneKey(c.phone) === key) ?? null;
}

export async function startClientPhoneVerify(
  _prev: PhoneAuthState,
  formData: FormData,
): Promise<PhoneAuthState> {
  try {
    const ip = await getClientIp();
    const shortLimit = consumeRateLimit(
      `phone:start:15m:${ip}`,
      PHONE_START_IP_SHORT,
    );
    if (!shortLimit.allowed) {
      await recordAudit({
        action: "phone_verify.blocked",
        ip,
        meta: { reason: "rate_limited_15m" },
      });
      return {
        error: `Слишком много запросов. Попробуйте через ${formatRetryDelay(shortLimit.retryAfterSec)}.`,
      };
    }
    const hourLimit = consumeRateLimit(
      `phone:start:1h:${ip}`,
      PHONE_START_IP_HOUR,
    );
    if (!hourLimit.allowed) {
      await recordAudit({
        action: "phone_verify.blocked",
        ip,
        meta: { reason: "rate_limited_1h" },
      });
      return {
        error: `Лимит запросов на подтверждение исчерпан. Попробуйте через ${formatRetryDelay(hourLimit.retryAfterSec)}.`,
      };
    }

    const purposeRaw = String(formData.get("purpose") ?? "REGISTER");
    const purpose = purposeRaw === "RESET" ? "RESET" : "REGISTER";
    const orgSlug = String(formData.get("org") ?? "") || null;
    const phoneE164 = toRuE164(String(formData.get("phone") ?? ""));

    if (!phoneE164) {
      return { error: "Введите российский номер (+7 9XX …)." };
    }

    const org = await resolveClientOrganization(orgSlug);
    if (!org) {
      return { error: "Мойка не найдена. Обновите страницу." };
    }

    const key = phoneKey(phoneE164);
    const existing = await findClientUserInOrg(org.id, key);

    if (purpose === "REGISTER" && existing?.passwordHash) {
      return {
        error: "Этот номер уже зарегистрирован. Войдите или сбросьте пароль.",
      };
    }
    if (purpose === "RESET" && !existing?.passwordHash) {
      return {
        error: "Аккаунта с этим номером нет. Зарегистрируйтесь.",
      };
    }

    const [recentMinute, recentHour] = await Promise.all([
      prisma.phoneVerifyChallenge.count({
        where: {
          organizationId: org.id,
          phoneKey: key,
          createdAt: { gt: new Date(Date.now() - 60_000) },
        },
      }),
      prisma.phoneVerifyChallenge.count({
        where: {
          organizationId: org.id,
          phoneKey: key,
          createdAt: { gt: new Date(Date.now() - 60 * 60 * 1000) },
        },
      }),
    ]);

    if (recentMinute > 0) {
      return { error: "Подождите минуту перед повторной отправкой." };
    }
    if (recentHour >= MAX_PHONE_CHALLENGES_PER_HOUR) {
      await recordAudit({
        action: "phone_verify.blocked",
        organizationId: org.id,
        ip,
        meta: { reason: "phone_hour_limit", purpose },
      });
      return {
        error: "Слишком много попыток для этого номера. Попробуйте через час.",
      };
    }

    const site = await getSiteContext();
    const allowMock = isDemoPhoneMockAllowed(site, org.slug);
    const started = await startPhoneVerify(phoneE164, { allowMock });

    if (!started.ok) {
      await recordAudit({
        action: "phone_verify.blocked",
        organizationId: org.id,
        ip,
        meta: {
          reason: started.reason,
          purpose,
          orgSlug: org.slug,
          host: site.host,
        },
      });
      return {
        error:
          started.reason === "not_configured"
            ? "Подтверждение по телефону сейчас не настроено. Обратитесь в мойку."
            : "Не удалось отправить код подтверждения. Попробуйте позже.",
      };
    }

    const challenge = await prisma.phoneVerifyChallenge.create({
      data: {
        organizationId: org.id,
        phone: phoneE164,
        phoneKey: key,
        purpose,
        codeHash: otpCodeHash(started.code),
        dialNumber: started.dialNumber,
        providerCheckId: started.providerCheckId,
        isMock: started.isMock,
        expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS),
      },
    });

    const info =
      started.channel === "call"
        ? "Позвоните на номер ниже с этого телефона, затем нажмите «Я позвонил»."
        : started.channel === "sms"
          ? "Код отправлен в SMS."
          : "Демо-режим: используйте код с экрана.";

    return {
      error: null,
      info,
      challengeId: challenge.id,
      channel: started.channel,
      dialNumber: started.dialNumber,
      demoCode: started.demoCode,
      phoneDisplay: formatRuPhoneDisplay(phoneE164),
    };
  } catch (error) {
    unstable_rethrow(error);
    console.error("startClientPhoneVerify", error);
    return { error: "Не удалось начать проверку номера." };
  }
}

export async function confirmClientPhoneVerify(
  _prev: PhoneAuthState,
  formData: FormData,
): Promise<PhoneAuthState> {
  try {
    const ip = await getClientIp();
    const ipLimit = consumeRateLimit(
      `phone:confirm:15m:${ip}`,
      PHONE_CONFIRM_IP_LIMIT,
    );
    if (!ipLimit.allowed) {
      return {
        error: `Слишком много попыток. Попробуйте через ${formatRetryDelay(ipLimit.retryAfterSec)}.`,
      };
    }

    const challengeId = String(formData.get("challengeId") ?? "");
    const mode = String(formData.get("mode") ?? "code"); // code | call
    const code = String(formData.get("code") ?? "").trim();

    const challenge = await prisma.phoneVerifyChallenge.findUnique({
      where: { id: challengeId },
    });
    if (!challenge || challenge.consumedAt || challenge.expiresAt < new Date()) {
      return { error: "Срок проверки истёк. Начните снова." };
    }
    if (challenge.attempts >= MAX_ATTEMPTS) {
      return { error: "Слишком много попыток. Начните снова." };
    }

    await prisma.phoneVerifyChallenge.update({
      where: { id: challenge.id },
      data: { attempts: { increment: 1 } },
    });

    let ok = false;
    if (mode === "call") {
      if (challenge.providerCheckId) {
        ok = await checkCallVerified(challenge.providerCheckId);
        if (!ok && !code) {
          return {
            error: null,
            info: "Звонок ещё не подтверждён. Позвоните и нажмите снова — или введите код из SMS.",
            challengeId: challenge.id,
            channel: "call",
            dialNumber: challenge.dialNumber,
            phoneDisplay: formatRuPhoneDisplay(challenge.phone),
          };
        }
      } else if (challenge.isMock) {
        // Только для mock-челленджа (demo-хост / dev), никогда для реальных SMS.
        const [site, org] = await Promise.all([
          getSiteContext(),
          prisma.organization.findUnique({
            where: { id: challenge.organizationId },
            select: { slug: true },
          }),
        ]);
        if (org && isDemoPhoneMockAllowed(site, org.slug)) {
          ok = true;
        }
      }
    }
    if (!ok) {
      if (!/^\d{4,6}$/.test(code)) {
        return {
          error: challenge.isMock
            ? "Введите код с экрана."
            : "Введите код из SMS.",
          challengeId: challenge.id,
          channel: challenge.isMock
            ? "mock"
            : challenge.dialNumber
              ? "call"
              : "sms",
          dialNumber: challenge.dialNumber,
          phoneDisplay: formatRuPhoneDisplay(challenge.phone),
        };
      }
      ok = otpCodesMatch(code, challenge.codeHash);
    }

    if (!ok) {
      return {
        error: "Неверный код.",
        challengeId: challenge.id,
        channel: challenge.isMock
          ? "mock"
          : challenge.providerCheckId
            ? "call"
            : "sms",
        dialNumber: challenge.dialNumber,
        phoneDisplay: formatRuPhoneDisplay(challenge.phone),
      };
    }

    await prisma.phoneVerifyChallenge.update({
      where: { id: challenge.id },
      data: { consumedAt: new Date() },
    });

    const grant = await prisma.phoneVerifiedGrant.create({
      data: {
        organizationId: challenge.organizationId,
        phone: challenge.phone,
        phoneKey: challenge.phoneKey,
        purpose: challenge.purpose,
        expiresAt: new Date(Date.now() + GRANT_TTL_MS),
      },
    });

    const jar = await cookies();
    jar.set(GRANT_COOKIE, signPhoneGrantToken(grant.id), {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: process.env.NODE_ENV === "production",
      maxAge: PHONE_GRANT_TTL_SEC,
    });

    if (challenge.purpose === "RESET") {
      redirect("/forgot/new-password");
    }
    redirect("/register/complete");
  } catch (error) {
    unstable_rethrow(error);
    console.error("confirmClientPhoneVerify", error);
    return { error: "Не удалось подтвердить номер." };
  }
}

async function consumeGrant(purpose: "REGISTER" | "RESET") {
  const jar = await cookies();
  const payload = verifyPhoneGrantToken(jar.get(GRANT_COOKIE)?.value);
  if (!payload) return null;
  const grant = await prisma.phoneVerifiedGrant.findUnique({
    where: { id: payload.gid },
  });
  if (
    !grant ||
    grant.consumedAt ||
    grant.expiresAt < new Date() ||
    grant.purpose !== purpose
  ) {
    return null;
  }
  return grant;
}

export async function completeClientRegistration(
  _prev: PhoneAuthState,
  formData: FormData,
): Promise<PhoneAuthState> {
  try {
    const name = String(formData.get("name") ?? "").trim();
    const password = String(formData.get("password") ?? "");
    const password2 = String(formData.get("password2") ?? "");

    if (name.length < 2) {
      return { error: "Укажите имя." };
    }
    if (password.length < 8) {
      return { error: "Пароль не короче 8 символов." };
    }
    if (password !== password2) {
      return { error: "Пароли не совпадают." };
    }

    const grant = await consumeGrant("REGISTER");
    if (!grant) {
      return { error: "Подтверждение номера истекло. Начните регистрацию снова." };
    }

    const existing = await findClientUserInOrg(grant.organizationId, grant.phoneKey);
    if (existing?.passwordHash) {
      return { error: "Этот номер уже зарегистрирован. Войдите." };
    }

    const customer = await findCustomerInOrg(grant.organizationId, grant.phoneKey);
    const passwordHash = hashPassword(password);
    const email = `c${grant.phoneKey}@users.washcore.local`;

    let userId: string;
    let sessionVersion: number;
    if (existing) {
      const updated = await prisma.user.update({
        where: { id: existing.id },
        data: {
          name: name || existing.name,
          phone: grant.phone,
          passwordHash,
          sessionVersion: { increment: 1 },
        },
      });
      userId = updated.id;
      sessionVersion = updated.sessionVersion;
    } else {
      const user = await prisma.user.create({
        data: {
          email,
          name: name || customer?.name || "Клиент",
          phone: grant.phone,
          passwordHash,
          memberships: {
            create: {
              organizationId: grant.organizationId,
              role: "CLIENT",
            },
          },
        },
      });
      userId = user.id;
      sessionVersion = user.sessionVersion;
    }

    if (customer) {
      await prisma.customer.update({
        where: { id: customer.id },
        data: {
          userId,
          name: name || customer.name,
          phone: grant.phone,
        },
      });
    } else {
      await prisma.customer.create({
        data: {
          organizationId: grant.organizationId,
          userId,
          name: name || "Клиент",
          phone: grant.phone,
        },
      });
    }

    await prisma.phoneVerifiedGrant.update({
      where: { id: grant.id },
      data: { consumedAt: new Date() },
    });

    const jar = await cookies();
    jar.delete(GRANT_COOKIE);
    await setSessionCookie(userId, sessionVersion);

    redirect("/client/vehicles/new?welcome=1");
  } catch (error) {
    unstable_rethrow(error);
    console.error("completeClientRegistration", error);
    return { error: "Не удалось завершить регистрацию." };
  }
}

export async function completeClientPasswordReset(
  _prev: PhoneAuthState,
  formData: FormData,
): Promise<PhoneAuthState> {
  try {
    const password = String(formData.get("password") ?? "");
    const password2 = String(formData.get("password2") ?? "");
    if (password.length < 8) {
      return { error: "Пароль не короче 8 символов." };
    }
    if (password !== password2) {
      return { error: "Пароли не совпадают." };
    }

    const grant = await consumeGrant("RESET");
    if (!grant) {
      return { error: "Подтверждение номера истекло. Начните снова." };
    }

    const user = await findClientUserInOrg(grant.organizationId, grant.phoneKey);
    if (!user) {
      return { error: "Аккаунт не найден." };
    }

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: hashPassword(password),
        phone: grant.phone,
        sessionVersion: { increment: 1 },
      },
    });

    await prisma.phoneVerifiedGrant.update({
      where: { id: grant.id },
      data: { consumedAt: new Date() },
    });

    const jar = await cookies();
    jar.delete(GRANT_COOKIE);
    await setSessionCookie(updated.id, updated.sessionVersion);
    await recordAudit({
      action: "auth.password.reset",
      organizationId: grant.organizationId,
      actor: { id: updated.id, email: updated.email, role: "CLIENT" },
      targetType: "User",
      targetId: updated.id,
    });

    redirect(homeForRole("CLIENT"));
  } catch (error) {
    unstable_rethrow(error);
    console.error("completeClientPasswordReset", error);
    return { error: "Не удалось сменить пароль." };
  }
}
