/**
 * Создаёт / обновляет админа системы.
 *
 *   DEMO_PASSWORD='секрет-мин-8' npx tsx scripts/ensure-platform-admin.ts
 */
import { config } from "dotenv";
import { existsSync } from "fs";
import { resolve } from "path";
import { PrismaClient, Role } from "@prisma/client";
import { hashPassword, verifyPassword } from "../src/lib/password";

const root = process.cwd();
if (!process.env.DEMO_PASSWORD?.trim()) {
  delete process.env.DEMO_PASSWORD;
}
config({ path: resolve(root, ".env"), override: true });

/** Один и тот же файл, что у Next: prisma/dev.db */
function resolveSqliteUrl(): string {
  const raw = process.env.DATABASE_URL?.trim() || "file:./prisma/dev.db";
  if (!raw.startsWith("file:")) {
    return raw;
  }
  let pathPart = raw.slice("file:".length);
  // ./dev.db (старый) → prisma/dev.db; ./prisma/dev.db — как есть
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
  const password = process.env.DEMO_PASSWORD?.trim();
  if (!password || password.length < 8) {
    throw new Error(
      "Нужен DEMO_PASSWORD (≥8).\n" +
        "  DEMO_PASSWORD='ваш-пароль' npx tsx scripts/ensure-platform-admin.ts",
    );
  }

  if (!(Role as Record<string, string>).PLATFORM_ADMIN) {
    throw new Error("Нет Role.PLATFORM_ADMIN — npx prisma generate");
  }

  const filePath = databaseUrl.startsWith("file:")
    ? databaseUrl.slice("file:".length)
    : null;
  console.log(`DB URL: ${databaseUrl}`);
  if (filePath) {
    console.log(`DB file exists: ${existsSync(filePath)} (${filePath})`);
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
    throw new Error("verifyPassword не проходит после записи.");
  }
  if (!check.memberships.some((m) => m.role === "PLATFORM_ADMIN")) {
    throw new Error("Нет membership PLATFORM_ADMIN.");
  }

  const washCount = await prisma.organization.count({
    where: { slug: { not: ORG_SLUG } },
  });

  console.log("OK: пользователь создан/обновлён");
  console.log(`  email: ${EMAIL}`);
  console.log(`  password length: ${password.length}`);
  console.log(`  washes in this DB: ${washCount}`);
  console.log("  вход: https://washcore.ru/login?staff=1");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
