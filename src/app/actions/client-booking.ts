"use server";

import { revalidatePath } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { orgIdOf } from "@/lib/tenant";
import { prisma } from "@/lib/prisma";
import { isWithinPostHours } from "@/lib/payroll";
import { assertPostSlotBookable } from "@/lib/post-booking-gate";
import { resolveServicePriceRub } from "@/lib/pricing";
import {
  effectiveVehicleClassId,
  lowestVehicleClass,
} from "@/lib/vehicle-catalog";
import {
  CLIENT_SLOT_SNAP_MIN,
  snapDurationMin,
} from "@/lib/client-slots";
import { BOARD_BOOKING_STATUSES } from "@/lib/booking";

export type ClientBookingState = {
  error: string | null;
};

function str(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function strAll(formData: FormData, key: string) {
  return formData
    .getAll(key)
    .filter((v): v is string => typeof v === "string")
    .map((v) => v.trim())
    .filter(Boolean);
}

function overlaps(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number,
) {
  return aStart < bEnd && bStart < aEnd;
}

/**
 * Самозапись из ЛК: создаёт запись со статусом NEW_FROM_CLIENT.
 * Заказ-наряд появится, когда администратор отметит «клиент приехал».
 * Поддерживает несколько услуг (serviceIds[]), как строки в ЗН.
 * Ошибки возвращаем в state — без «server error» на всю страницу.
 */
export async function createClientSelfBooking(
  _prev: ClientBookingState,
  formData: FormData,
): Promise<ClientBookingState> {
  try {
    const session = await requireSession(["CLIENT"]);
    const organizationId = orgIdOf(session);

    const vehicleId = str(formData, "vehicleId");
    const serviceIds = Array.from(
      new Set([
        ...strAll(formData, "serviceIds"),
        ...(str(formData, "serviceId") ? [str(formData, "serviceId")] : []),
      ]),
    );
    const startsAtIso = str(formData, "startsAtIso");
    const postId = str(formData, "postId");

    if (!vehicleId || serviceIds.length === 0 || !startsAtIso || !postId) {
      return { error: "Выберите услуги, автомобиль и время" };
    }

    const startsAt = new Date(startsAtIso);
    if (Number.isNaN(startsAt.getTime())) {
      return { error: "Некорректное время записи" };
    }
    if (startsAt.getTime() < Date.now() - 60_000) {
      return { error: "Нельзя записаться на прошедшее время" };
    }

    const minutes = startsAt.getHours() * 60 + startsAt.getMinutes();
    if (minutes % CLIENT_SLOT_SNAP_MIN !== 0) {
      return {
        error: `Время записи должно быть кратно ${CLIENT_SLOT_SNAP_MIN} минутам`,
      };
    }

    const customer = await prisma.customer.findFirst({
      where: { organizationId, userId: session.id },
    });
    if (!customer) {
      return {
        error: "Профиль клиента не найден. Обратитесь в точку.",
      };
    }

    const [vehicle, services, post] = await Promise.all([
      prisma.vehicle.findFirst({
        where: {
          id: vehicleId,
          organizationId,
          customerId: customer.id,
        },
      }),
      prisma.service.findMany({
        where: {
          id: { in: serviceIds },
          organizationId,
          isActive: true,
        },
        include: { classPrices: true },
      }),
      prisma.servicePost.findFirst({
        where: { id: postId, organizationId, isActive: true },
      }),
    ]);

    if (!vehicle) return { error: "Автомобиль не найден" };
    if (!vehicle.plate.trim()) {
      return {
        error: "Для записи укажите госномер автомобиля в профиле",
      };
    }
    if (!post) return { error: "Пост не найден" };
    if (services.length === 0) return { error: "Услуги не найдены" };
    if (services.length !== serviceIds.length) {
      return { error: "Часть выбранных услуг недоступна" };
    }

    const ordered = serviceIds
      .map((id) => services.find((s) => s.id === id))
      .filter((s): s is (typeof services)[number] => Boolean(s));

    const lowestClass = await lowestVehicleClass(prisma, organizationId);
    const priceClassId = effectiveVehicleClassId(vehicle, lowestClass?.id);
    const priceMayChange =
      vehicle.modelNotInCatalog && !vehicle.vehicleClassId;

    const lineData = ordered.map((service) => ({
      organizationId,
      serviceId: service.id,
      name: service.name,
      priceRub: resolveServicePriceRub(service, priceClassId),
      durationMin: service.durationMin,
      quantity: 1,
    }));

    const rawDuration = lineData.reduce(
      (sum, l) => sum + l.durationMin * l.quantity,
      0,
    );
    const durationMin = snapDurationMin(rawDuration);
    const plannedAmountRub = lineData.reduce(
      (sum, l) => sum + l.priceRub * l.quantity,
      0,
    );
    const serviceName = lineData.map((l) => l.name).join(", ");

    if (
      !isWithinPostHours(
        startsAt,
        durationMin,
        post.workStartHour,
        post.workEndHour,
      )
    ) {
      const pad = (n: number) => String(n).padStart(2, "0");
      return {
        error: `Запись на «${post.name}» возможна с ${pad(post.workStartHour)}:00 до ${pad(post.workEndHour)}:00`,
      };
    }

    const staffingErr = await assertPostSlotBookable(
      organizationId,
      post,
      startsAt,
      durationMin,
    );
    if (staffingErr) return { error: staffingErr };

    const slotEnd = startsAt.getTime() + durationMin * 60_000;
    const windowStart = new Date(startsAt.getTime() - 8 * 60 * 60_000);
    const windowEnd = new Date(slotEnd + 8 * 60 * 60_000);

    const [existingBookings, openWorkOrders] = await Promise.all([
      prisma.booking.findMany({
        where: {
          organizationId,
          postId: post.id,
          startsAt: { gte: windowStart, lte: windowEnd },
        },
        select: {
          startsAt: true,
          durationMin: true,
          status: true,
          workOrderId: true,
        },
      }),
      prisma.workOrder.findMany({
        where: {
          organizationId,
          postId: post.id,
          status: "IN_PROGRESS",
          scheduledAt: { gte: windowStart, lte: windowEnd },
        },
        select: {
          scheduledAt: true,
          lines: { select: { durationMin: true, quantity: true } },
        },
      }),
    ]);

    const conflictBooking = existingBookings.some((b) => {
      if (b.workOrderId) return false;
      if (!BOARD_BOOKING_STATUSES.has(String(b.status))) return false;
      const bEnd = b.startsAt.getTime() + b.durationMin * 60_000;
      return overlaps(startsAt.getTime(), slotEnd, b.startsAt.getTime(), bEnd);
    });
    if (conflictBooking) {
      return { error: "Это время уже занято. Выберите другой слот." };
    }

    const conflictWo = openWorkOrders.some((wo) => {
      if (!wo.scheduledAt) return false;
      const dur = Math.max(
        CLIENT_SLOT_SNAP_MIN,
        wo.lines.reduce((s, l) => s + l.durationMin * l.quantity, 0),
      );
      const woEnd = wo.scheduledAt.getTime() + dur * 60_000;
      return overlaps(
        startsAt.getTime(),
        slotEnd,
        wo.scheduledAt.getTime(),
        woEnd,
      );
    });
    if (conflictWo) {
      return { error: "Это время уже занято. Выберите другой слот." };
    }

    const vehicleInfo = `${vehicle.make} ${vehicle.model} · ${vehicle.plate}`;

    const booking = await prisma.booking.create({
      data: {
        organizationId,
        clientId: session.id,
        customerId: customer.id,
        postId: post.id,
        serviceName,
        plannedAmountRub,
        vehicleInfo,
        vehicleId: vehicle.id,
        startsAt,
        durationMin,
        status: "NEW_FROM_CLIENT",
        fromClient: true,
        priceMayChange,
        lines: {
          create: lineData,
        },
      },
    });

    revalidatePath("/client");
    revalidatePath("/client/book");
    revalidatePath("/client/orders");
    revalidatePath("/owner/bookings");
    revalidatePath("/owner/desk");
    revalidatePath("/owner/planned");
    redirect(`/client?booked=${booking.id}`);
  } catch (err) {
    // redirect() / notFound() — пробрасываем штатно
    unstable_rethrow(err);
    console.error("createClientSelfBooking", err);
    return {
      error:
        err instanceof Error
          ? err.message
          : "Не удалось создать запись. Попробуйте ещё раз.",
    };
  }
}
