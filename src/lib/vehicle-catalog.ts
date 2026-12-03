import type { Prisma, PrismaClient } from "@prisma/client";

type Db = PrismaClient | Prisma.TransactionClient;

/** Госномер: верхний регистр, без пробелов и дефисов. */
export function normalizePlate(raw: string): string {
  return raw.replace(/[\s-]+/g, "").toUpperCase();
}

export function normalizeCatalogName(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

/** Наименьшая категория мойки — первый класс по sortOrder. */
export async function lowestVehicleClass(db: Db, organizationId: string) {
  return db.vehicleClass.findFirst({
    where: { organizationId },
    orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
  });
}

/**
 * Класс для расчёта цены: у авто не из справочника без класса —
 * наименьшая категория; иначе класс авто (или null → базовая цена услуги).
 */
export function effectiveVehicleClassId(
  vehicle: {
    vehicleClassId: string | null;
    modelNotInCatalog: boolean;
  },
  lowestClassId: string | null | undefined,
): string | null {
  if (vehicle.vehicleClassId) return vehicle.vehicleClassId;
  if (vehicle.modelNotInCatalog && lowestClassId) return lowestClassId;
  return null;
}

/** Ищет марку+модель в справочнике без учёта регистра. */
export async function matchCatalogModel(
  db: Db,
  organizationId: string,
  make: string,
  model: string,
) {
  const makeKey = normalizeCatalogName(make).toLowerCase();
  const modelKey = normalizeCatalogName(model).toLowerCase();
  if (!makeKey || !modelKey) return null;
  const models = await db.vehicleModel.findMany({
    where: { organizationId },
    include: { make: true },
  });
  return (
    models.find(
      (m) =>
        m.make.name.toLowerCase() === makeKey &&
        m.name.toLowerCase() === modelKey,
    ) ?? null
  );
}

/** Типовой набор: tier 0 — наименьшая категория, 1 — средняя, 2 — наибольшая. */
const STARTER_CATALOG: Record<string, [string, 0 | 1 | 2][]> = {
  Lada: [
    ["Granta", 0],
    ["Vesta", 0],
    ["Largus", 1],
    ["Niva Legend", 1],
    ["Niva Travel", 1],
    ["XRAY", 1],
  ],
  Toyota: [
    ["Corolla", 0],
    ["Camry", 0],
    ["RAV4", 1],
    ["Highlander", 2],
    ["Land Cruiser Prado", 2],
    ["Land Cruiser 300", 2],
  ],
  Kia: [
    ["Rio", 0],
    ["Ceed", 0],
    ["Optima", 0],
    ["Sportage", 1],
    ["Sorento", 2],
    ["Carnival", 2],
  ],
  Hyundai: [
    ["Solaris", 0],
    ["Elantra", 0],
    ["Creta", 1],
    ["Tucson", 1],
    ["Santa Fe", 2],
    ["Palisade", 2],
  ],
  Volkswagen: [
    ["Polo", 0],
    ["Golf", 0],
    ["Passat", 0],
    ["Tiguan", 1],
    ["Touareg", 2],
    ["Multivan", 2],
  ],
  Skoda: [
    ["Rapid", 0],
    ["Octavia", 0],
    ["Karoq", 1],
    ["Kodiaq", 2],
  ],
  Renault: [
    ["Logan", 0],
    ["Sandero", 0],
    ["Duster", 1],
    ["Arkana", 1],
  ],
  Nissan: [
    ["Almera", 0],
    ["Qashqai", 1],
    ["X-Trail", 1],
    ["Murano", 2],
    ["Patrol", 2],
  ],
  Mazda: [
    ["Mazda3", 0],
    ["Mazda6", 0],
    ["CX-5", 1],
    ["CX-9", 2],
  ],
  Ford: [
    ["Focus", 0],
    ["Mondeo", 0],
    ["Kuga", 1],
    ["Explorer", 2],
    ["Transit", 2],
  ],
  Chevrolet: [
    ["Cruze", 0],
    ["Niva", 1],
    ["Tahoe", 2],
  ],
  Honda: [
    ["Civic", 0],
    ["CR-V", 1],
    ["Pilot", 2],
  ],
  Mitsubishi: [
    ["Lancer", 0],
    ["ASX", 1],
    ["Outlander", 1],
    ["Pajero Sport", 2],
  ],
  Subaru: [
    ["Impreza", 0],
    ["Forester", 1],
    ["Outback", 1],
  ],
  BMW: [
    ["3 Series", 0],
    ["5 Series", 0],
    ["X3", 1],
    ["X5", 2],
    ["X7", 2],
  ],
  "Mercedes-Benz": [
    ["C-Class", 0],
    ["E-Class", 0],
    ["GLC", 1],
    ["GLE", 2],
    ["G-Class", 2],
    ["V-Class", 2],
  ],
  Audi: [
    ["A4", 0],
    ["A6", 0],
    ["Q3", 1],
    ["Q5", 1],
    ["Q7", 2],
  ],
  Lexus: [
    ["ES", 0],
    ["NX", 1],
    ["RX", 1],
    ["LX", 2],
  ],
  Haval: [
    ["Jolion", 1],
    ["F7", 1],
    ["Dargo", 2],
  ],
  Chery: [
    ["Tiggo 4", 1],
    ["Tiggo 7 Pro", 1],
    ["Tiggo 8 Pro", 2],
  ],
  Geely: [
    ["Coolray", 1],
    ["Atlas", 1],
    ["Monjaro", 2],
  ],
  UAZ: [
    ["Patriot", 2],
    ["Hunter", 2],
  ],
};

/** Привязывает авто без catalogModelId к совпадающей записи справочника. */
export async function linkVehiclesToCatalog(db: Db, organizationId: string) {
  const [models, vehicles] = await Promise.all([
    db.vehicleModel.findMany({
      where: { organizationId },
      include: { make: true },
    }),
    db.vehicle.findMany({ where: { organizationId, catalogModelId: null } }),
  ]);
  const key = (make: string, model: string) =>
    `${normalizeCatalogName(make).toLowerCase()}|${normalizeCatalogName(model).toLowerCase()}`;
  const byKey = new Map(models.map((m) => [key(m.make.name, m.name), m]));
  let linked = 0;
  for (const v of vehicles) {
    const m = byKey.get(key(v.make, v.model));
    if (!m) continue;
    await db.vehicle.update({
      where: { id: v.id },
      data: {
        catalogModelId: m.id,
        modelNotInCatalog: false,
        vehicleClassId: v.vehicleClassId ?? m.vehicleClassId,
      },
    });
    linked += 1;
  }
  return linked;
}

/** Идемпотентно: добавляет только отсутствующие марки/модели. */
export async function importStarterCatalog(db: Db, organizationId: string) {
  const classes = await db.vehicleClass.findMany({
    where: { organizationId },
    orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
  });
  const classFor = (tier: 0 | 1 | 2) =>
    classes.length === 0 ? null : classes[Math.min(tier, classes.length - 1)].id;

  let makesAdded = 0;
  let modelsAdded = 0;
  for (const [makeName, models] of Object.entries(STARTER_CATALOG)) {
    let make = await db.vehicleMake.findUnique({
      where: { organizationId_name: { organizationId, name: makeName } },
    });
    if (!make) {
      make = await db.vehicleMake.create({
        data: { organizationId, name: makeName },
      });
      makesAdded += 1;
    }
    for (const [modelName, tier] of models) {
      const exists = await db.vehicleModel.findUnique({
        where: { makeId_name: { makeId: make.id, name: modelName } },
      });
      if (exists) continue;
      await db.vehicleModel.create({
        data: {
          organizationId,
          makeId: make.id,
          name: modelName,
          vehicleClassId: classFor(tier),
        },
      });
      modelsAdded += 1;
    }
  }
  const vehiclesLinked = await linkVehiclesToCatalog(db, organizationId);
  return { makesAdded, modelsAdded, vehiclesLinked };
}
