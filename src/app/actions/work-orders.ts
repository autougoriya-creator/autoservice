"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { PaymentMethod } from "@prisma/client";
import { recordAudit } from "@/lib/audit";
import { accrueClientLoyaltyOnClose } from "@/lib/client-loyalty";
import { getOrgFeatures } from "@/lib/org-features";
import { prisma } from "@/lib/prisma";
import { resolveServicePriceRub } from "@/lib/pricing";
import {
  effectiveVehicleClassId,
  lowestVehicleClass,
} from "@/lib/vehicle-catalog";
import { orgIdOf, requireStaffSession } from "@/lib/tenant";
import { applyNormWriteoff } from "@/lib/warehouse";
import {
  canTransitionWorkOrderStatus,
  workOrderTotal,
} from "@/lib/work-order";

function str(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function intOr(formData: FormData, key: string, fallback: number) {
  const raw = str(formData, key);
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : fallback;
}

function intOrNull(formData: FormData, key: string) {
  const raw = str(formData, key);
  if (!raw) return null;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : null;
}

const allowedPayments: PaymentMethod[] = [
  "CASH",
  "TERMINAL",
  "INVOICE",
  "CASH_AND_TERMINAL",
];

function revalidateWorkOrder(id: string) {
  revalidatePath("/owner/work-orders");
  revalidatePath(`/owner/work-orders/${id}`);
  revalidatePath("/owner/desk");
  revalidatePath("/owner/my-work");
  revalidatePath("/owner/cash");
  revalidatePath("/client");
  revalidatePath("/client/orders");
}

export async function createWorkOrder(formData: FormData) {
  const session = await requireStaffSession();
  const organizationId = orgIdOf(session);
  const customerId = str(formData, "customerId");
  const vehicleId = str(formData, "vehicleId");
  const notes = str(formData, "notes") || null;
  const serviceIds = formData.getAll("serviceIds").filter(
    (v): v is string => typeof v === "string" && v.length > 0,
  );

  if (!customerId || !vehicleId) {
    throw new Error("Выберите клиента и автомобиль");
  }
  if (serviceIds.length === 0) {
    throw new Error("Добавьте хотя бы одну услугу");
  }

  const [customer, vehicle, services] = await Promise.all([
    prisma.customer.findFirst({ where: { id: customerId, organizationId } }),
    prisma.vehicle.findFirst({
      where: { id: vehicleId, organizationId, customerId },
    }),
    prisma.service.findMany({
      where: { organizationId, id: { in: serviceIds }, isActive: true },
      include: { classPrices: true },
    }),
  ]);

  if (!customer || !vehicle) throw new Error("Клиент или авто не найдены");
  if (services.length === 0) throw new Error("Услуги не найдены");

  const lowestClass = await lowestVehicleClass(prisma, organizationId);
  const priceClassId = effectiveVehicleClassId(vehicle, lowestClass?.id);

  const updated = await prisma.organization.update({
    where: { id: organizationId },
    data: { workOrderSeq: { increment: 1 } },
  });

  const workOrder = await prisma.workOrder.create({
    data: {
      organizationId,
      number: updated.workOrderSeq,
      status: "IN_PROGRESS",
      customerId,
      vehicleId,
      notes,
      lines: {
        create: services.map((service) => {
          const requested = intOr(
            formData,
            `durationMin_${service.id}`,
            service.durationMin,
          );
          // Админ может увеличить норму, но не уменьшить
          const durationMin = Math.max(service.durationMin, requested);
          return {
            serviceId: service.id,
            name: service.name,
            priceRub: resolveServicePriceRub(service, priceClassId),
            durationMin,
            quantity: 1,
          };
        }),
      },
    },
  });

  revalidatePath("/owner/work-orders");
  redirect(`/owner/work-orders/${workOrder.id}`);
}

function parsePaymentSplit(
  formData: FormData,
  paymentMethod: PaymentMethod,
  totalRub: number,
): { cashPaidRub: number | null; terminalPaidRub: number | null } {
  let cashPaidRub: number | null = null;
  let terminalPaidRub: number | null = null;

  if (paymentMethod === "CASH_AND_TERMINAL") {
    cashPaidRub = intOrNull(formData, "cashPaidRub");
    terminalPaidRub = intOrNull(formData, "terminalPaidRub");
    if (
      cashPaidRub === null ||
      terminalPaidRub === null ||
      cashPaidRub < 0 ||
      terminalPaidRub < 0
    ) {
      throw new Error(
        "Для «нал + терминал» укажите суммы: сколько в кассу и сколько по терминалу",
      );
    }
    if (cashPaidRub + terminalPaidRub !== totalRub) {
      throw new Error(
        `Сумма нал + терминал должна равняться итогу заказ-наряда (${totalRub} ₽)`,
      );
    }
    if (cashPaidRub === 0 || terminalPaidRub === 0) {
      throw new Error(
        "Обе доли должны быть больше нуля — иначе выберите «Наличные» или «Терминал»",
      );
    }
  } else if (paymentMethod === "CASH") {
    cashPaidRub = totalRub;
  } else if (paymentMethod === "TERMINAL") {
    terminalPaidRub = totalRub;
  }

  return { cashPaidRub, terminalPaidRub };
}

/**
 * intent=save — сохранить вид оплаты без смены статуса;
 * intent=close — закрыть ЗН (статус CLOSED + оплата).
 */
export async function updateWorkOrderStatus(formData: FormData) {
  const session = await requireStaffSession();
  const organizationId = orgIdOf(session);
  const id = str(formData, "id");
  const intent = str(formData, "intent") || "save";
  const paymentMethodRaw = str(formData, "paymentMethod");

  if (!id || (intent !== "save" && intent !== "close")) {
    throw new Error("Некорректный запрос");
  }

  const current = await prisma.workOrder.findFirst({
    where: { id, organizationId },
    include: { lines: true },
  });
  if (!current) throw new Error("Заказ-наряд не найден");

  if (intent === "close") {
    if (current.status === "CLOSED") {
      throw new Error("Заказ-наряд уже закрыт");
    }
    if (!canTransitionWorkOrderStatus(current.status, "CLOSED")) {
      throw new Error(
        "Недопустимый переход статуса. Цепочка заказ-наряда: в работе → закрыт",
      );
    }
    if (!allowedPayments.includes(paymentMethodRaw as PaymentMethod)) {
      throw new Error("Укажите вид оплаты для закрытия заказ-наряда");
    }
    const paymentMethod = paymentMethodRaw as PaymentMethod;
    const totalRub = workOrderTotal(current.lines);
    const { cashPaidRub, terminalPaidRub } = parsePaymentSplit(
      formData,
      paymentMethod,
      totalRub,
    );

    const features = await getOrgFeatures(organizationId);
    const writeOffByNorms =
      Boolean(features?.warehouse) && str(formData, "writeOffByNorms") === "1";
    const now = new Date();
    await prisma.workOrder.updateMany({
      where: { id, organizationId },
      data: {
        status: "CLOSED",
        paymentMethod,
        cashPaidRub,
        terminalPaidRub,
        paidAt: now,
        completedAt: now,
      },
    });
    if (writeOffByNorms) {
      await applyNormWriteoff({
        organizationId,
        workOrderId: id,
        createdById: session.id,
        note: "Списание по нормам при закрытии ЗН",
      });
      revalidatePath("/owner/warehouse");
      revalidatePath("/owner/warehouse/reconcile");
    }
    await accrueClientLoyaltyOnClose({
      organizationId,
      customerId: current.customerId,
      totalRub,
    });
    await recordAudit({
      action: "work_order.closed",
      organizationId,
      actor: {
        id: session.id,
        email: session.email,
        role: session.membership.role,
      },
      targetType: "WorkOrder",
      targetId: id,
      meta: { number: current.number, paymentMethod, totalRub },
    });
    revalidatePath("/owner/clients");
    revalidatePath("/client");
  } else {
    if (current.status === "CLOSED") {
      throw new Error("Закрытый заказ-наряд нельзя менять");
    }
    // Сохранить вид оплаты (черновик) без смены статуса и без paidAt
    if (!paymentMethodRaw) {
      await prisma.workOrder.updateMany({
        where: { id, organizationId },
        data: {
          paymentMethod: null,
          cashPaidRub: null,
          terminalPaidRub: null,
        },
      });
    } else {
      if (!allowedPayments.includes(paymentMethodRaw as PaymentMethod)) {
        throw new Error("Некорректный вид оплаты");
      }
      const paymentMethod = paymentMethodRaw as PaymentMethod;
      const totalRub = workOrderTotal(current.lines);
      const { cashPaidRub, terminalPaidRub } = parsePaymentSplit(
        formData,
        paymentMethod,
        totalRub,
      );
      await prisma.workOrder.updateMany({
        where: { id, organizationId },
        data: {
          paymentMethod,
          cashPaidRub,
          terminalPaidRub,
        },
      });
    }
  }

  revalidateWorkOrder(id);
  redirect(`/owner/work-orders/${id}`);
}

/**
 * Админ или мойщик добавляет услугу в заказ-наряд
 * (мойщик — по просьбе клиента; админ — при проверке/проведении).
 */
export async function addWorkOrderLine(formData: FormData) {
  const session = await requireStaffSession();
  const organizationId = orgIdOf(session);
  const workOrderId = str(formData, "workOrderId");
  const serviceId = str(formData, "serviceId");
  const quantity = Math.max(1, intOr(formData, "quantity", 1));

  if (!workOrderId || !serviceId) {
    throw new Error("Выберите услугу");
  }

  const workOrder = await prisma.workOrder.findFirst({
    where: { id: workOrderId, organizationId },
    include: { vehicle: true },
  });
  if (!workOrder) throw new Error("Заказ-наряд не найден");
  if (workOrder.status === "CLOSED") {
    throw new Error("Нельзя добавить услугу в закрытый заказ-наряд");
  }

  const service = await prisma.service.findFirst({
    where: { id: serviceId, organizationId, isActive: true },
    include: { classPrices: true },
  });
  if (!service) throw new Error("Услуга не найдена");

  const requested = intOr(formData, "durationMin", service.durationMin);
  const durationMin = Math.max(service.durationMin, requested);

  const lowestClass = await lowestVehicleClass(prisma, organizationId);
  const priceClassId = effectiveVehicleClassId(
    workOrder.vehicle,
    lowestClass?.id,
  );

  await prisma.workOrderLine.create({
    data: {
      workOrderId,
      serviceId: service.id,
      name: service.name,
      priceRub: resolveServicePriceRub(service, priceClassId),
      durationMin,
      quantity,
    },
  });

  revalidateWorkOrder(workOrderId);
  redirect(`/owner/work-orders/${workOrderId}`);
}

export async function updateWorkOrderNotes(formData: FormData) {
  const session = await requireStaffSession();
  const organizationId = orgIdOf(session);
  const id = str(formData, "id");
  const notes = str(formData, "notes") || null;

  await prisma.workOrder.updateMany({
    where: { id, organizationId },
    data: { notes },
  });

  revalidatePath(`/owner/work-orders/${id}`);
  redirect(`/owner/work-orders/${id}`);
}
