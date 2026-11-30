/**
 * Создаёт / обновляет админа системы без полного seed.
 *
 *   cd /var/www/autoservice
 *   DEMO_PASSWORD='секрет' npx tsx scripts/ensure-platform-admin.ts
 *
 * Или с паролем из .env (dotenv подхватит сам):
 *   npx tsx scripts/ensure-platform-admin.ts
 */
import { config } from "dotenv";
import { resolve } from "path";
import { PrismaClient, Role } from "@prisma/client";
import { hashPassword, verifyPassword } from "../src/lib/password";

// Пустой export DEMO_PASSWORD= из shell перекрывает .env — сбрасываем и грузим файл заново.
if (!process.env.DEMO_PASSWORD?.trim()) {
  delete process.env.DEMO_PASSWORD;
}
config({ path: resolve(process.cwd(), ".env"), override: true });

const prisma = new PrismaClient();
const EMAIL = "platform@washcore.local";
const ORG_SLUG = "_platform";

async function main() {
  const password = process.env.DEMO_PASSWORD?.trim();
  if (!password || password.length < 8) {
    throw new Error(
      "В .env нет DEMO_PASSWORD (или короче 8 символов).\n" +
        "Задай явно:\n" +
        "  DEMO_PASSWORD='ваш-пароль-мин-8' npx tsx scripts/ensure-platform-admin.ts\n" +
        "Или допиши DEMO_PASSWORD=... в /var/www/autoservice/.env",
    );
  }

  if (!(Role as Record<string, string>).PLATFORM_ADMIN) {
    throw new Error(
      "В Prisma Client нет Role.PLATFORM_ADMIN — сделай: npx prisma generate && npm run build",
    );
  }

  const passwordHash = hashPassword(password);

  const org = await prisma.organization.upsert({
    where: { slug: ORG_SLUG },
    create: { name: "WashCore Platform", slug: ORG_SLUG },
    update: { name: "WashCore Platform" },
  });

  const user = await prisma.user.upsert({
    where: { email: EMAIL },
    create: {
      email: EMAIL,
      name: "Админ системы",
      phone: "+79000000001",
      passwordHash,
    },
    update: { passwordHash, name: "Админ системы" },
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
    throw new Error("Пароль записался, но verifyPassword не проходит — баг хеша.");
  }
  if (!check.memberships.some((m) => m.role === "PLATFORM_ADMIN")) {
    throw new Error("Нет membership PLATFORM_ADMIN.");
  }

  console.log("OK: пользователь создан/обновлён");
  console.log(`  email: ${EMAIL}`);
  console.log(`  role: PLATFORM_ADMIN`);
  console.log(`  password length: ${password.length} (из DEMO_PASSWORD, не печатаем)`);
  console.log(`  db: ${process.env.DATABASE_URL ?? "(не задан)"}`);
  console.log("  вход: washcore.ru → Войти → этот email + DEMO_PASSWORD → /platform");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
