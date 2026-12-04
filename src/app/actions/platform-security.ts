"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { recordAudit } from "@/lib/audit";
import { requireSession, setSessionCookie } from "@/lib/auth";
import { verifyPassword } from "@/lib/password";
import { prisma } from "@/lib/prisma";
import {
  decryptTotpSecret,
  encryptTotpSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCodes,
  verifyAndConsumeRecoveryCode,
  verifyTotpCode,
} from "@/lib/totp";

export type PlatformSecurityState = {
  error: string | null;
  ok?: string | null;
  recoveryCodes?: string[];
};

async function requirePlatformAdminUser() {
  const session = await requireSession(["PLATFORM_ADMIN"]);
  const user = await prisma.user.findUnique({
    where: { id: session.id },
  });
  if (!user) {
    throw new Error("Пользователь не найден");
  }
  return { session, user };
}

export async function startPlatformTotpSetup(
  _prev: PlatformSecurityState,
  _formData: FormData,
): Promise<PlatformSecurityState> {
  void _prev;
  void _formData;
  try {
    const { user } = await requirePlatformAdminUser();
    if (user.totpEnabledAt) {
      revalidatePath("/platform/security");
      return { error: null };
    }

    const secret = generateTotpSecret();
    await prisma.user.update({
      where: { id: user.id },
      data: { totpPendingSecretEnc: encryptTotpSecret(secret) },
    });
    revalidatePath("/platform/security");
    return { error: null };
  } catch (error) {
    unstable_rethrow(error);
    console.error("startPlatformTotpSetup", error);
    return { error: "Не удалось начать настройку 2FA." };
  }
}

export async function cancelPlatformTotpSetup(
  _prev: PlatformSecurityState,
  _formData: FormData,
): Promise<PlatformSecurityState> {
  void _prev;
  void _formData;
  try {
    const { user } = await requirePlatformAdminUser();
    await prisma.user.update({
      where: { id: user.id },
      data: { totpPendingSecretEnc: null },
    });
    revalidatePath("/platform/security");
    return { error: null, ok: "Настройка 2FA отменена." };
  } catch (error) {
    unstable_rethrow(error);
    console.error("cancelPlatformTotpSetup", error);
    return { error: "Не удалось отменить настройку 2FA." };
  }
}

export async function confirmPlatformTotpSetup(
  _prev: PlatformSecurityState,
  formData: FormData,
): Promise<PlatformSecurityState> {
  try {
    const { session, user } = await requirePlatformAdminUser();
    if (user.totpEnabledAt) {
      return { error: "Двухфакторная защита уже включена." };
    }
    if (!user.totpPendingSecretEnc) {
      return { error: "Сначала нажмите «Настроить 2FA», чтобы получить QR-код." };
    }

    const password = String(formData.get("password") ?? "");
    if (!verifyPassword(password, user.passwordHash)) {
      return { error: "Неверный текущий пароль." };
    }

    const code = String(formData.get("code") ?? "").trim();
    const secret = decryptTotpSecret(user.totpPendingSecretEnc);
    const check = verifyTotpCode(secret, code);
    if (!check.valid) {
      return {
        error: "Неверный 6-значный код. Проверьте приложение и время на телефоне.",
      };
    }

    const recoveryCodes = generateRecoveryCodes(8);
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        totpSecretEnc: user.totpPendingSecretEnc,
        totpPendingSecretEnc: null,
        totpEnabledAt: new Date(),
        totpRecoveryHashes: hashRecoveryCodes(recoveryCodes),
        totpLastStep: check.step,
        sessionVersion: { increment: 1 },
      },
    });

    await setSessionCookie(updated.id, updated.sessionVersion);
    await recordAudit({
      action: "auth.2fa.enabled",
      organizationId: session.membership.organization.id,
      actor: { id: user.id, email: user.email, role: "PLATFORM_ADMIN" },
      targetType: "User",
      targetId: user.id,
    });

    revalidatePath("/platform/security");
    return {
      error: null,
      ok: "Двухфакторная защита включена. Сохраните резервные коды — они показываются один раз.",
      recoveryCodes,
    };
  } catch (error) {
    unstable_rethrow(error);
    console.error("confirmPlatformTotpSetup", error);
    return { error: "Не удалось включить 2FA. Попробуйте ещё раз." };
  }
}

export async function regeneratePlatformRecoveryCodes(
  _prev: PlatformSecurityState,
  formData: FormData,
): Promise<PlatformSecurityState> {
  try {
    const { session, user } = await requirePlatformAdminUser();
    if (!user.totpEnabledAt || !user.totpSecretEnc) {
      return { error: "Двухфакторная защита не включена." };
    }

    const password = String(formData.get("password") ?? "");
    const code = String(formData.get("code") ?? "").trim();

    if (!verifyPassword(password, user.passwordHash)) {
      return { error: "Неверный текущий пароль." };
    }

    const secret = decryptTotpSecret(user.totpSecretEnc);
    const check = verifyTotpCode(secret, code, { lastStep: user.totpLastStep });
    if (!check.valid) {
      return { error: "Неверный 6-значный код из приложения." };
    }

    const recoveryCodes = generateRecoveryCodes(8);
    await prisma.user.update({
      where: { id: user.id },
      data: {
        totpRecoveryHashes: hashRecoveryCodes(recoveryCodes),
        totpLastStep: check.step,
      },
    });

    await recordAudit({
      action: "auth.2fa.recovery_regenerated",
      organizationId: session.membership.organization.id,
      actor: { id: user.id, email: user.email, role: "PLATFORM_ADMIN" },
      targetType: "User",
      targetId: user.id,
    });

    revalidatePath("/platform/security");
    return {
      error: null,
      ok: "Новые резервные коды созданы. Старые больше не действуют.",
      recoveryCodes,
    };
  } catch (error) {
    unstable_rethrow(error);
    console.error("regeneratePlatformRecoveryCodes", error);
    return { error: "Не удалось перевыпустить резервные коды." };
  }
}

export async function disablePlatformTotp(
  _prev: PlatformSecurityState,
  formData: FormData,
): Promise<PlatformSecurityState> {
  try {
    const { session, user } = await requirePlatformAdminUser();
    if (!user.totpEnabledAt || !user.totpSecretEnc) {
      return { error: "Двухфакторная защита уже выключена." };
    }

    const password = String(formData.get("password") ?? "");
    const code = String(formData.get("code") ?? "").trim();

    if (!verifyPassword(password, user.passwordHash)) {
      return { error: "Неверный текущий пароль." };
    }

    const secret = decryptTotpSecret(user.totpSecretEnc);
    const totpCheck = verifyTotpCode(secret, code, {
      lastStep: user.totpLastStep,
    });
    const recoveryCheck = totpCheck.valid
      ? { matched: false as const }
      : verifyAndConsumeRecoveryCode(code, user.totpRecoveryHashes);

    if (!totpCheck.valid && !recoveryCheck.matched) {
      return {
        error: "Неверный код. Введите 6 цифр из приложения или резервный код.",
      };
    }

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        totpSecretEnc: null,
        totpPendingSecretEnc: null,
        totpEnabledAt: null,
        totpRecoveryHashes: null,
        totpLastStep: null,
        sessionVersion: { increment: 1 },
      },
    });

    await setSessionCookie(updated.id, updated.sessionVersion);
    await recordAudit({
      action: "auth.2fa.disabled",
      organizationId: session.membership.organization.id,
      actor: { id: user.id, email: user.email, role: "PLATFORM_ADMIN" },
      targetType: "User",
      targetId: user.id,
    });

    revalidatePath("/platform/security");
    return {
      error: null,
      ok: "Двухфакторная защита отключена.",
    };
  } catch (error) {
    unstable_rethrow(error);
    console.error("disablePlatformTotp", error);
    return { error: "Не удалось отключить 2FA." };
  }
}

export async function revokeOtherPlatformSessions(
  _prev: PlatformSecurityState,
): Promise<PlatformSecurityState> {
  void _prev;
  try {
    const { session, user } = await requirePlatformAdminUser();
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { sessionVersion: { increment: 1 } },
    });
    await setSessionCookie(updated.id, updated.sessionVersion);
    await recordAudit({
      action: "auth.sessions.revoked",
      organizationId: session.membership.organization.id,
      actor: { id: user.id, email: user.email, role: "PLATFORM_ADMIN" },
      targetType: "User",
      targetId: user.id,
    });
    revalidatePath("/platform/security");
    return {
      error: null,
      ok: "Все остальные сессии завершены. Текущий вход сохранён.",
    };
  } catch (error) {
    unstable_rethrow(error);
    console.error("revokeOtherPlatformSessions", error);
    return { error: "Не удалось завершить другие сессии." };
  }
}
