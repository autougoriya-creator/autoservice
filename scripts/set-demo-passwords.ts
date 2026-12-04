/**
 * Сменить пароль ТОЛЬКО у демо-кабинетов без полного db:seed.
 *
 *   DEMO_PASSWORD='новый-пароль' npx tsx scripts/set-demo-passwords.ts
 *
 * Обновляет owner/admin/staff/client@demo.local (и доп. staff в seed).
 * Админ портала platform@washcore.local управляется ОТДЕЛЬНО:
 *   PLATFORM_ADMIN_PASSWORD='...' npx tsx scripts/ensure-platform-admin.ts
 */
import { config } from "dotenv";
import { resolve } from "path";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/password";

const root = process.cwd();
const cliPassword = process.env.DEMO_PASSWORD?.trim() || "";
config({ path: resolve(root, ".env"), override: true });

function resolveSqliteUrl(): string {
  const raw = process.env.DATABASE_URL?.trim() || "file:./prisma/dev.db";
  if (!raw.startsWith("file:")) return raw;
  let pathPart = raw.slice("file:".length);
  if (pathPart === "./dev.db" || pathPart === "dev.db") {
    pathPart = "./prisma/dev.db";
  }
  return `file:${resolve(root, pathPart.replace(/^\.\//, ""))}`;
}

const EMAILS = [
  "owner@demo.local",
  "admin@demo.local",
  "staff@demo.local",
  "washer@demo.local",
  "mechanic@demo.local",
  "client@demo.local",
] as const;

async function main() {
  const password = cliPassword || process.env.DEMO_PASSWORD?.trim();
  if (!password || password.length < 8) {
    console.error(
      "Задай DEMO_PASSWORD (минимум 8 символов), например:\n" +
        "  DEMO_PASSWORD='WashDemo!42' npx tsx scripts/set-demo-passwords.ts",
    );
    process.exit(1);
  }

  const databaseUrl = resolveSqliteUrl();
  const prisma = new PrismaClient({
    datasources: { db: { url: databaseUrl } },
  });
  const passwordHash = hashPassword(password);

  try {
    const result = await prisma.user.updateMany({
      where: { email: { in: [...EMAILS] } },
      data: {
        passwordHash,
        sessionVersion: { increment: 1 },
      },
    });
    console.log(
      `Обновлено демо-пользователей: ${result.count} (старые сессии сброшены)`,
    );
    console.log("Логины:");
    for (const email of [
      "owner@demo.local",
      "admin@demo.local",
      "staff@demo.local",
      "client@demo.local",
    ]) {
      console.log(`  ${email}`);
    }
    console.log("Пароль задан из DEMO_PASSWORD (в лог не печатаем).");
    console.log(
      "Примечание: platform@washcore.local не затронут — используйте scripts/ensure-platform-admin.ts с PLATFORM_ADMIN_PASSWORD.",
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
