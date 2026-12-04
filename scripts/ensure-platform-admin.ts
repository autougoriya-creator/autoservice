/**
 * Создаёт / обновляет админа портала (platform@washcore.local).
 * Пароль берётся из PLATFORM_ADMIN_PASSWORD (не из DEMO_PASSWORD!).
 *
 *   PLATFORM_ADMIN_PASSWORD='сильный-пароль-мин-10' npx tsx scripts/ensure-platform-admin.ts
 *
 * Аварийный сброс 2FA (если утеряны телефон и резервные коды):
 *   npx tsx scripts/ensure-platform-admin.ts --reset-2fa
 *   (можно совместить с PLATFORM_ADMIN_PASSWORD='...' для одновременной смены пароля)
 */
import { config } from "dotenv";
import { existsSync } from "fs";
import { resolve } from "path";
import { PrismaClient, Role } from "@prisma/client";
import { hashPassword, verifyPassword } from "../src/lib/password";

const root = process.cwd();
const cliPassword = process.env.PLATFORM_ADMIN_PASSWORD?.trim() || "";
const resetTwoFactor = process.argv.includes("--reset-2fa");

config({ path: resolve(root, ".env"), override: true });

/** Один и тот же файл, что у Next: prisma/dev.db */
function resolveSqliteUrl(): string {
  const raw = process.env.DATABASE_URL?.trim() || "file:./prisma/dev.db";
  if (!raw.startsWith("file:")) {
    return raw;
  }
  let pathPart = raw.slice("file:".length);
  if (pathPart === "./dev.db" || pathPart === "dev.db") {
    pathPart = "./prisma/dev.db";
  }
  const abs = resolve(root, pathPart.replace(/^\.\//, ""));
  return `file:${abs}`;
}

const databaseUrl = resolveSqliteUrl();
process.env.DATABASE_URL = databaseUrl;

const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
const EMAIL = "platform@washcore.local";
const ORG_SLUG = "_platform";

async function main() {
  const password = cliPassword || process.env.PLATFORM_ADMIN_PASSWORD?.trim() || "";

  if (!(Role as Record<string, string>).PLATFORM_ADMIN) {
    throw new Error("Нет Role.PLATFORM_ADMIN — выполните npx prisma generate");
  }

  const filePath = databaseUrl.startsWith("file:")
    ? databaseUrl.slice("file:".length)
    : null;
  console.log(`DB URL: ${databaseUrl}`);
  if (filePath) {
    console.log(`DB file exists: ${existsSync(filePath)} (${filePath})`);
  }

  // Режим только сброса 2FA без смены пароля (если пользователь уже существует)
  if (resetTwoFactor && !password) {
    const existingUser = await prisma.user.findUnique({
      where: { email: EMAIL },
    });
    if (!existingUser) {
      throw new Error(
        "Админ портала не найден. Задайте PLATFORM_ADMIN_PASSWORD чтобы создать его.",
      );
    }
    await prisma.user.update({
      where: { id: existingUser.id },
      data: {
        totpSecretEnc: null,
        totpPendingSecretEnc: null,
        totpEnabledAt: null,
        totpRecoveryHashes: null,
        totpLastStep: null,
        sessionVersion: { increment: 1 },
      },
    });
    console.log("OK: 2FA сброшена, старые сессии отозваны.");
    console.log(`  email: ${EMAIL}`);
    return;
  }

  if (password.length < 10) {
    throw new Error(
      "Нужен PLATFORM_ADMIN_PASSWORD (минимум 10 символов; не используйте DEMO_PASSWORD).\n" +
        "  PLATFORM_ADMIN_PASSWORD='ваш-сильный-пароль' npx tsx scripts/ensure-platform-admin.ts",
    );
  }

  const passwordHash = hashPassword(password);

  const org = await prisma.organization.upsert({
    where: { slug: ORG_SLUG },
    create: { name: "WashCore Platform", slug: ORG_SLUG },
    update: { name: "WashCore Platform" },
  });

  const reset2faFields = resetTwoFactor
    ? {
        totpSecretEnc: null,
        totpPendingSecretEnc: null,
        totpEnabledAt: null,
        totpRecoveryHashes: null,
        totpLastStep: null,
      }
    : {};

  const user = await prisma.user.upsert({
    where: { email: EMAIL },
    create: {
      email: EMAIL,
      name: "Админ системы",
      phone: "+79000000001",
      passwordHash,
    },
    update: {
      passwordHash,
      name: "Админ системы",
      sessionVersion: { increment: 1 },
      ...reset2faFields,
    },
  });

  const existing = await prisma.membership.findFirst({
    where: { organizationId: org.id, userId: user.id },
  });
  if (!existing) {
    await prisma.membership.create({
      data: {
        organizationId: org.id,
        userId: user.id,
        role: Role.PLATFORM_ADMIN,
      },
    });
  } else if (existing.role !== Role.PLATFORM_ADMIN) {
    await prisma.membership.update({
      where: { id: existing.id },
      data: { role: Role.PLATFORM_ADMIN },
    });
  }

  const check = await prisma.user.findUnique({
    where: { email: EMAIL },
    include: { memberships: true },
  });
  if (!check?.passwordHash || !verifyPassword(password, check.passwordHash)) {
    throw new Error("verifyPassword не проходит после записи.");
  }
  if (!check.memberships.some((m) => m.role === "PLATFORM_ADMIN")) {
    throw new Error("Нет membership PLATFORM_ADMIN.");
  }

  const washCount = await prisma.organization.count({
    where: { slug: { not: ORG_SLUG } },
  });

  console.log("OK: админ портала создан/обновлён (старые сессии отозваны)");
  console.log(`  email: ${EMAIL}`);
  console.log(`  password length: ${password.length}`);
  console.log(`  sessionVersion: ${check.sessionVersion}`);
  console.log(`  2FA enabled: ${Boolean(check.totpEnabledAt)}`);
  if (resetTwoFactor) console.log("  2FA: сброшена флагом --reset-2fa");
  console.log(`  washes in this DB: ${washCount}`);
  console.log("  вход: https://washcore.ru/login?staff=1");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
