"use server";

import { revalidatePath } from "next/cache";
import { requireManagementSession, orgIdOf } from "@/lib/tenant";
import { prisma } from "@/lib/prisma";
import { resolveServicePriceRub } from "@/lib/pricing";
import {
  importStarterCatalog,
  normalizeCatalogName,
} from "@/lib/vehicle-catalog";

function str(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function revalidateCatalog() {
  revalidatePath("/owner/catalog");
  revalidatePath("/owner/vehicles");
  revalidatePath("/owner/bookings");
  revalidatePath("/client/vehicles");
  revalidatePath("/client/book");
}

async function classIdOrNull(organizationId: string, raw: string) {
  if (!raw) return null;
  const vc = await prisma.vehicleClass.findFirst({
    where: { id: raw, organizationId },
  });
  if (!vc) throw new Error("Категория не найдена");
  return vc.id;
}

async function findOrCreateMake(organizationId: string, rawName: string) {
  const name = normalizeCatalogName(rawName);
  if (!name) throw new Error("Укажите марку");
  const makes = await prisma.vehicleMake.findMany({ where: { organizationId } });
  const found = makes.find((m) => m.name.toLowerCase() === name.toLowerCase());
  if (found) return found;
  return prisma.vehicleMake.create({ data: { organizationId, name } });
}

export async function createVehicleMake(formData: FormData) {
  const session = await requireManagementSession();
  const organizationId = orgIdOf(session);
  await findOrCreateMake(organizationId, str(formData, "name"));
  revalidateCatalog();
}

export async function deleteVehicleMake(formData: FormData) {
  const session = await requireManagementSession();
  const organizationId = orgIdOf(session);
  await prisma.vehicleMake.deleteMany({
    where: { id: str(formData, "id"), organizationId },
  });
  revalidateCatalog();
}

export async function createVehicleModel(formData: FormData) {
  const session = await requireManagementSession();
  const organizationId = orgIdOf(session);
  const makeId = str(formData, "makeId");
  const name = normalizeCatalogName(str(formData, "name"));
  if (!name) throw new Error("Укажите модель");
  const make = await prisma.vehicleMake.findFirst({
    where: { id: makeId, organizationId },
    include: { models: true },
  });
  if (!make) throw new Error("Марка не найдена");
  if (make.models.some((m) => m.name.toLowerCase() === name.toLowerCase())) {
    throw new Error("Такая модель уже есть у этой марки");
  }
  const vehicleClassId = await classIdOrNull(
    organizationId,
    str(formData, "vehicleClassId"),
  );
  await prisma.vehicleModel.create({
    data: { organizationId, makeId: make.id, name, vehicleClassId },
  });
  revalidateCatalog();
}

export async function updateVehicleModel(formData: FormData) {
  const session = await requireManagementSession();
  const organizationId = orgIdOf(session);
  const id = str(formData, "id");
  const model = await prisma.vehicleModel.findFirst({
    where: { id, organizationId },
    include: { make: { include: { models: true } } },
  });
  if (!model) throw new Error("Модель не найдена");
  const name = normalizeCatalogName(str(formData, "name")) || model.name;
  if (
    model.make.models.some(
      (m) => m.id !== id && m.name.toLowerCase() === name.toLowerCase(),
    )
  ) {
    throw new Error("Такая модель уже есть у этой марки");
  }
  const vehicleClassId = await classIdOrNull(
    organizationId,
    str(formData, "vehicleClassId"),
  );
  await prisma.$transaction([
    prisma.vehicleModel.update({
      where: { id },
      data: { name, vehicleClassId },
    }),
    prisma.vehicle.updateMany({
      where: { organizationId, catalogModelId: id },
      data: { vehicleClassId, model: name },
    }),
  ]);
  revalidateCatalog();
}

export async function deleteVehicleModel(formData: FormData) {
  const session = await requireManagementSession();
  const organizationId = orgIdOf(session);
  await prisma.vehicleModel.deleteMany({
    where: { id: str(formData, "id"), organizationId },
  });
  revalidateCatalog();
}

export async function importStarterVehicleCatalog() {
  const session = await requireManagementSession();
  await importStarterCatalog(prisma, orgIdOf(session));
  revalidateCatalog();
}

/**
 * Админ вносит марку/модель из клиентского авто «нет в справочнике»,
 * задаёт категорию и привязывает авто; будущие записи получают точную цену.
 */
export async function resolveVehicleInCatalog(formData: FormData) {
  const session = await requireManagementSession();
  const organizationId = orgIdOf(session);
  const vehicleId = str(formData, "vehicleId");
  const modelName = normalizeCatalogName(str(formData, "model"));
  if (!modelName) throw new Error("Укажите модель");

  const vehicle = await prisma.vehicle.findFirst({
    where: { id: vehicleId, organizationId },
  });
  if (!vehicle) throw new Error("Автомобиль не найден");

  const vehicleClassId = await classIdOrNull(
    organizationId,
    str(formData, "vehicleClassId"),
  );
  if (!vehicleClassId) throw new Error("Выберите категорию");

  const make = await findOrCreateMake(organizationId, str(formData, "make"));
  const existing = await prisma.vehicleModel.findMany({
    where: { makeId: make.id },
  });
  const found = existing.find(
    (m) => m.name.toLowerCase() === modelName.toLowerCase(),
  );
  const model = found
    ? await prisma.vehicleModel.update({
        where: { id: found.id },
        data: { vehicleClassId },
      })
    : await prisma.vehicleModel.create({
        data: { organizationId, makeId: make.id, name: modelName, vehicleClassId },
      });

  await prisma.vehicle.updateMany({
    where: { organizationId, catalogModelId: model.id },
    data: { vehicleClassId },
  });
  await prisma.vehicle.update({
    where: { id: vehicle.id },
    data: {
      catalogModelId: model.id,
      modelNotInCatalog: false,
      vehicleClassId,
      make: make.name,
      model: model.name,
    },
  });

  const bookings = await prisma.booking.findMany({
    where: {
      organizationId,
      vehicleId: vehicle.id,
      workOrderId: null,
      priceMayChange: true,
      startsAt: { gte: new Date() },
    },
    include: { lines: true },
  });
  if (bookings.length > 0) {
    const serviceIds = [
      ...new Set(
        bookings.flatMap((b) =>
          b.lines.map((l) => l.serviceId).filter((x): x is string => !!x),
        ),
      ),
    ];
    const services = await prisma.service.findMany({
      where: { organizationId, id: { in: serviceIds } },
      include: { classPrices: true },
    });
    const byId = new Map(services.map((s) => [s.id, s]));
    for (const b of bookings) {
      let total = 0;
      for (const l of b.lines) {
        const svc = l.serviceId ? byId.get(l.serviceId) : null;
        const price = svc
          ? resolveServicePriceRub(svc, vehicleClassId)
          : l.priceRub;
        total += price * l.quantity;
        if (price !== l.priceRub) {
          await prisma.bookingLine.update({
            where: { id: l.id },
            data: { priceRub: price },
          });
        }
      }
      await prisma.booking.update({
        where: { id: b.id },
        data: {
          priceMayChange: false,
          plannedAmountRub: b.lines.length > 0 ? total : b.plannedAmountRub,
          vehicleInfo: `${make.name} ${model.name} · ${vehicle.plate}`,
        },
      });
    }
  }

  revalidateCatalog();
  revalidatePath(`/owner/vehicles/${vehicle.id}`);
}
