"use server";

import { revalidatePath } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { orgIdOf } from "@/lib/tenant";
import {
  matchCatalogModel,
  normalizeCatalogName,
  normalizePlate,
} from "@/lib/vehicle-catalog";

export type ClientVehicleState = {
  error: string | null;
};

function str(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Клиент добавляет авто в профиль: марка/модель из справочника
 * либо вручную с галочкой «нет в справочнике». Госномер обязателен.
 */
export async function addClientVehicle(
  _prev: ClientVehicleState,
  formData: FormData,
): Promise<ClientVehicleState> {
  try {
    const session = await requireSession(["CLIENT"]);
    const organizationId = orgIdOf(session);

    const customer = await prisma.customer.findFirst({
      where: { organizationId, userId: session.id },
    });
    if (!customer) {
      return { error: "Профиль клиента не найден. Обратитесь в точку." };
    }

    const plate = normalizePlate(str(formData, "plate"));
    if (!plate) return { error: "Укажите госномер" };
    if (plate.length < 4 || plate.length > 12) {
      return { error: "Госномер указан некорректно" };
    }

    const notInCatalog = formData.get("notInCatalog") === "on";
    const yearRaw = str(formData, "year");
    const year = yearRaw ? Number.parseInt(yearRaw, 10) : null;
    if (
      year !== null &&
      (!Number.isFinite(year) || year < 1950 || year > new Date().getFullYear() + 1)
    ) {
      return { error: "Год выпуска указан некорректно" };
    }
    const color = str(formData, "color") || null;

    const duplicate = await prisma.vehicle.findFirst({
      where: { organizationId, customerId: customer.id, plate },
    });
    if (duplicate) {
      return { error: "Автомобиль с таким госномером уже есть в профиле" };
    }

    let make: string;
    let model: string;
    let catalogModelId: string | null = null;
    let vehicleClassId: string | null = null;
    let modelNotInCatalog = false;

    if (notInCatalog) {
      make = normalizeCatalogName(str(formData, "customMake"));
      model = normalizeCatalogName(str(formData, "customModel"));
      if (!make || !model) {
        return { error: "Укажите марку и модель вручную" };
      }
      const matched = await matchCatalogModel(prisma, organizationId, make, model);
      if (matched) {
        make = matched.make.name;
        model = matched.name;
        catalogModelId = matched.id;
        vehicleClassId = matched.vehicleClassId;
      } else {
        modelNotInCatalog = true;
      }
    } else {
      const modelId = str(formData, "modelId");
      if (!modelId) return { error: "Выберите марку и модель" };
      const found = await prisma.vehicleModel.findFirst({
        where: { id: modelId, organizationId },
        include: { make: true },
      });
      if (!found) return { error: "Модель не найдена в справочнике" };
      make = found.make.name;
      model = found.name;
      catalogModelId = found.id;
      vehicleClassId = found.vehicleClassId;
    }

    await prisma.vehicle.create({
      data: {
        organizationId,
        customerId: customer.id,
        catalogModelId,
        vehicleClassId,
        modelNotInCatalog,
        make,
        model,
        plate,
        year,
        color,
      },
    });

    revalidatePath("/client");
    revalidatePath("/client/vehicles");
    revalidatePath("/client/book");
    revalidatePath("/owner/catalog");
    revalidatePath("/owner/vehicles");

    const returnTo = str(formData, "returnTo");
    redirect(returnTo === "/client/book" ? returnTo : "/client/vehicles");
  } catch (err) {
    unstable_rethrow(err);
    console.error("addClientVehicle", err);
    return { error: "Не удалось сохранить автомобиль. Попробуйте ещё раз." };
  }
}
