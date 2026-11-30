/**
 * Сменить пароль у демо-кабинетов без полного db:seed.
 *
 *   DEMO_PASSWORD='новый-пароль' npx tsx scripts/set-demo-passwords.ts
 *
 * Обновляет owner/admin/staff/client@demo.local (и доп. staff в seed).
 */
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/password";

const EMAILS = [
  "platform@washcore.local",
  "owner@demo.local",
  "admin@demo.local",
  "staff@demo.local",
  "washer@demo.local",
  "mechanic@demo.local",
  "client@demo.local",
] as const;

async function main() {
  const password = process.env.DEMO_PASSWORD?.trim();
  if (!password || password.length < 8) {
    console.error(
      "Задай DEMO_PASSWORD (минимум 8 символов), например:\n" +
        "  DEMO_PASSWORD='WashDemo!42' npx tsx scripts/set-demo-passwords.ts",
    );
    process.exit(1);
  }

  const prisma = new PrismaClient();
  const passwordHash = hashPassword(password);

  try {
    const result = await prisma.user.updateMany({
      where: { email: { in: [...EMAILS] } },
      data: { passwordHash },
    });
    console.log(`Обновлено пользователей: ${result.count}`);
    console.log("Логины:");
    for (const email of [
      "platform@washcore.local",
      "owner@demo.local",
      "admin@demo.local",
      "staff@demo.local",
      "client@demo.local",
    ]) {
      console.log(`  ${email}`);
    }
    console.log("Пароль задан из DEMO_PASSWORD (в лог не печатаем).");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
