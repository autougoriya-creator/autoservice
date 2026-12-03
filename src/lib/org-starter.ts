import type { Prisma, PrismaClient } from "@prisma/client";
import { importStarterCatalog } from "./vehicle-catalog";

type Db = PrismaClient | Prisma.TransactionClient;

const VEHICLE_CLASSES = [
  { code: "1", name: "Легковой", sortOrder: 1 },
  { code: "2", name: "Кроссовер", sortOrder: 2 },
  { code: "3", name: "Внедорожник / минивэн", sortOrder: 3 },
] as const;

/** Минимальный прайс, чтобы запись и ЗН работали без полного demo-seed. */
const STARTER_SERVICES: {
  name: string;
  durationMin: number;
  prices: [number, number, number];
}[] = [
  { name: "Экспресс-мойка", durationMin: 20, prices: [600, 750, 900] },
  { name: "Комплексная мойка", durationMin: 45, prices: [1200, 1500, 1800] },
  { name: "Пылесос салона", durationMin: 15, prices: [400, 500, 600] },
];

/**
 * Каркас новой мойки (не витрина demo):
 * 1 пост, классы авто, базовые услуги с ценами.
 * Без сотрудников/клиентов/записей — их заводит владелец.
 */
export async function seedWashStarter(db: Db, organizationId: string) {
  const existingPosts = await db.servicePost.count({ where: { organizationId } });
  if (existingPosts === 0) {
    await db.servicePost.create({
      data: {
        organizationId,
        name: "Пост 1",
        sortOrder: 1,
        workStartHour: 8,
        workEndHour: 20,
      },
    });
  }

  const existingClasses = await db.vehicleClass.count({
    where: { organizationId },
  });
  let classes = await db.vehicleClass.findMany({
    where: { organizationId },
    orderBy: { sortOrder: "asc" },
  });
  if (existingClasses === 0) {
    classes = [];
    for (const c of VEHICLE_CLASSES) {
      classes.push(
        await db.vehicleClass.create({
          data: { organizationId, ...c },
        }),
      );
    }
  }

  const existingServices = await db.service.count({ where: { organizationId } });
  if (existingServices === 0 && classes.length >= 3) {
    for (const s of STARTER_SERVICES) {
      const service = await db.service.create({
        data: {
          organizationId,
          name: s.name,
          priceRub: s.prices[0],
          durationMin: s.durationMin,
        },
      });
      await db.serviceClassPrice.createMany({
        data: classes.slice(0, 3).map((vc, ci) => ({
          organizationId,
          serviceId: service.id,
          vehicleClassId: vc.id,
          priceRub: s.prices[ci] ?? s.prices[0],
        })),
      });
    }
  }

  if ((await db.vehicleMake.count({ where: { organizationId } })) === 0) {
    await importStarterCatalog(db, organizationId);
  }

  return {
    posts: await db.servicePost.count({ where: { organizationId } }),
    classes: await db.vehicleClass.count({ where: { organizationId } }),
    services: await db.service.count({ where: { organizationId } }),
  };
}

export type WashSetupStatus = {
  posts: number;
  services: number;
  staffFloor: number;
  shiftsAhead: number;
};

/** Статус онбординга для пустого/нового контура. */
export async function getWashSetupStatus(
  db: Db,
  organizationId: string,
): Promise<WashSetupStatus> {
  const now = new Date();
  const [posts, services, staffFloor, shiftsAhead] = await Promise.all([
    db.servicePost.count({ where: { organizationId, isActive: true } }),
    db.service.count({ where: { organizationId, isActive: true } }),
    db.staffProfile.count({
      where: {
        organizationId,
        isActive: true,
        user: { memberships: { some: { organizationId, role: "STAFF" } } },
      },
    }),
    db.staffShift.count({
      where: {
        organizationId,
        postId: { not: null },
        endsAt: { gte: now },
      },
    }),
  ]);
  return { posts, services, staffFloor, shiftsAhead };
}
