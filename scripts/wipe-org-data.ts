/**
 * Очищает операционные данные мойки (пустой тестовый контур).
 * Оставляет: Organization + пользователей с ролью OWNER (и их membership).
 *
 *   npx tsx scripts/wipe-org-data.ts sever
 *   npx tsx scripts/wipe-org-data.ts sever --yes
 */
import { config } from "dotenv";
import { resolve } from "path";
import { PrismaClient } from "@prisma/client";

const root = process.cwd();
config({ path: resolve(root, ".env"), override: true });

function resolveSqliteUrl(): string {
  const raw = process.env.DATABASE_URL?.trim() || "file:./prisma/dev.db";
  if (!raw.startsWith("file:")) return raw;
  let pathPart = raw.slice("file:".length);
  if (pathPart === "./dev.db" || pathPart === "dev.db") pathPart = "./prisma/dev.db";
  return `file:${resolve(root, pathPart.replace(/^\.\//, ""))}`;
}

const databaseUrl = resolveSqliteUrl();
const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });

const PROTECTED = new Set(["demo", "_platform"]);

async function main() {
  const slug = (process.argv[2] || "").trim().toLowerCase();
  const yes = process.argv.includes("--yes");

  if (!slug) {
    console.error("Usage: npx tsx scripts/wipe-org-data.ts <slug> [--yes]");
    process.exit(1);
  }
  if (PROTECTED.has(slug) && !process.argv.includes("--force")) {
    console.error(
      `Отказ: «${slug}» защищён (demo/_platform). Для принудительно: --force --yes`,
    );
    process.exit(1);
  }

  const org = await prisma.organization.findUnique({ where: { slug } });
  if (!org) {
    console.error(`Мойка slug=${slug} не найдена. DB: ${databaseUrl}`);
    process.exit(1);
  }

  const before = {
    posts: await prisma.servicePost.count({ where: { organizationId: org.id } }),
    services: await prisma.service.count({ where: { organizationId: org.id } }),
    customers: await prisma.customer.count({ where: { organizationId: org.id } }),
    bookings: await prisma.booking.count({ where: { organizationId: org.id } }),
    workOrders: await prisma.workOrder.count({ where: { organizationId: org.id } }),
    staff: await prisma.staffProfile.count({ where: { organizationId: org.id } }),
    memberships: await prisma.membership.count({ where: { organizationId: org.id } }),
  };

  console.log(`Org: ${org.name} (${org.slug}) id=${org.id}`);
  console.log("Before:", before);
  console.log("DB:", databaseUrl);

  if (!yes) {
    console.log("Dry-run. Добавьте --yes чтобы выполнить очистку.");
    return;
  }

  await prisma.$transaction(async (tx) => {
    const oid = org.id;

    await tx.bookingLine.deleteMany({ where: { organizationId: oid } });
    await tx.booking.deleteMany({ where: { organizationId: oid } });

    await tx.stockMovement.deleteMany({ where: { organizationId: oid } });
    await tx.workOrderLine.deleteMany({
      where: { workOrder: { organizationId: oid } },
    });
    await tx.workOrder.deleteMany({ where: { organizationId: oid } });
    await tx.order.deleteMany({ where: { organizationId: oid } });

    await tx.serviceFluidNorm.deleteMany({ where: { organizationId: oid } });
    await tx.serviceClassPrice.deleteMany({ where: { organizationId: oid } });
    await tx.service.deleteMany({ where: { organizationId: oid } });
    await tx.fluidSku.deleteMany({ where: { organizationId: oid } });

    await tx.vehicle.deleteMany({ where: { organizationId: oid } });
    await tx.vehicleModel.deleteMany({ where: { organizationId: oid } });
    await tx.vehicleMake.deleteMany({ where: { organizationId: oid } });
    await tx.customer.deleteMany({ where: { organizationId: oid } });
    await tx.vehicleClass.deleteMany({ where: { organizationId: oid } });

    await tx.postAssignment.deleteMany({ where: { organizationId: oid } });
    await tx.staffShift.deleteMany({ where: { organizationId: oid } });
    await tx.staffProfile.deleteMany({ where: { organizationId: oid } });
    await tx.servicePost.deleteMany({ where: { organizationId: oid } });

    await tx.phoneVerifyChallenge.deleteMany({ where: { organizationId: oid } });
    await tx.phoneVerifiedGrant.deleteMany({ where: { organizationId: oid } });

    const nonOwners = await tx.membership.findMany({
      where: { organizationId: oid, role: { not: "OWNER" } },
      select: { userId: true },
    });
    const candidateUserIds = [...new Set(nonOwners.map((m) => m.userId))];

    await tx.membership.deleteMany({
      where: { organizationId: oid, role: { not: "OWNER" } },
    });

    for (const userId of candidateUserIds) {
      const left = await tx.membership.count({ where: { userId } });
      if (left === 0) {
        await tx.user.delete({ where: { id: userId } }).catch(() => {
          /* мог остаться clientId на чужих данных — пропускаем */
        });
      }
    }

    await tx.organization.update({
      where: { id: oid },
      data: {
        workOrderSeq: 0,
        adminUpsellBonusPercent: 0,
      },
    });
  });

  const after = {
    posts: await prisma.servicePost.count({ where: { organizationId: org.id } }),
    services: await prisma.service.count({ where: { organizationId: org.id } }),
    customers: await prisma.customer.count({ where: { organizationId: org.id } }),
    bookings: await prisma.booking.count({ where: { organizationId: org.id } }),
    workOrders: await prisma.workOrder.count({ where: { organizationId: org.id } }),
    staff: await prisma.staffProfile.count({ where: { organizationId: org.id } }),
    memberships: await prisma.membership.count({ where: { organizationId: org.id } }),
  };
  console.log("After:", after);
  console.log("OK: контур пустой, OWNER сохранён.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
