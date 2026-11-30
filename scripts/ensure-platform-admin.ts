/**
 * Создаёт / обновляет админа системы без полного seed.
 *   DEMO_PASSWORD='секрет' npx tsx scripts/ensure-platform-admin.ts
 */
import "dotenv/config";
import { PrismaClient, Role } from "@prisma/client";
import { hashPassword } from "../src/lib/password";

const prisma = new PrismaClient();
const EMAIL = "platform@washcore.local";
const ORG_SLUG = "_platform";

async function main() {
  const password = process.env.DEMO_PASSWORD?.trim();
  if (!password || password.length < 8) {
    throw new Error(
      "Задай DEMO_PASSWORD (мин. 8 символов):\n  DEMO_PASSWORD='…' npx tsx scripts/ensure-platform-admin.ts",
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

  console.log(`OK: ${EMAIL} → /platform (пароль из DEMO_PASSWORD)`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
