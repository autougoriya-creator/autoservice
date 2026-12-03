import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { lowestVehicleClass } from "@/lib/vehicle-catalog";
import { CLIENT_SLOT_SNAP_MIN } from "@/lib/client-slots";
import { workOrderDuration } from "@/lib/work-order";
import { ClientBookingForm } from "@/components/client-booking-form";
import { EmptyStub, SectionTitle } from "@/components/ui";

/** Уже идущие записи/ЗН тоже блокируют слоты — смотрим назад как на сервере. */
const BUSY_LOOKBACK_MS = 8 * 60 * 60 * 1000;

export default async function ClientBookPage() {
  const session = await requireSession(["CLIENT"]);
  const orgId = session.membership.organization.id;

  const customer = await prisma.customer.findFirst({
    where: { organizationId: orgId, userId: session.id },
    include: {
      vehicles: {
        include: { vehicleClass: true },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (!customer) {
    return (
      <div>
        <SectionTitle
          eyebrow="Запись"
          title="Онлайн-запись"
          description="Выберите услугу, автомобиль и удобное время."
        />
        <EmptyStub
          title="Профиль не найден"
          description="Ваш аккаунт не привязан к карточке клиента. Обратитесь к администратору точки."
        />
      </div>
    );
  }

  const now = new Date();
  const horizon = new Date(now);
  horizon.setDate(horizon.getDate() + 15);
  const busyFrom = new Date(now.getTime() - BUSY_LOOKBACK_MS);

  const [services, posts, bookings, workOrders, staffShifts, lowestClass] =
    await Promise.all([
      prisma.service.findMany({
        where: { organizationId: orgId, isActive: true },
        include: { classPrices: true },
        orderBy: { name: "asc" },
      }),
      prisma.servicePost.findMany({
        where: { organizationId: orgId, isActive: true },
        orderBy: { sortOrder: "asc" },
      }),
      prisma.booking.findMany({
        where: {
          organizationId: orgId,
          // Не только будущие старты: запись с 11:00 на 90 мин всё ещё занимает 12:00
          startsAt: { gte: busyFrom, lte: horizon },
          workOrderId: null,
        },
        select: {
          startsAt: true,
          durationMin: true,
          postId: true,
          status: true,
        },
      }),
      prisma.workOrder.findMany({
        where: { organizationId: orgId },
        include: { lines: true },
      }),
      prisma.staffShift.findMany({
        where: {
          organizationId: orgId,
          postId: { not: null },
          startsAt: { lte: horizon },
          endsAt: { gte: now },
        },
        select: {
          postId: true,
          startsAt: true,
          endsAt: true,
        },
      }),
      lowestVehicleClass(prisma, orgId),
    ]);

  const bookingBusyStatuses = new Set([
    "NEW",
    "NEW_FROM_CLIENT",
    "CONFIRMED",
  ]);
  const woBusyStatuses = new Set(["IN_PROGRESS"]);

  const busy = [
    ...bookings
      .filter(
        (b) =>
          b.postId != null &&
          bookingBusyStatuses.has(String(b.status)) &&
          // ещё не закончились
          b.startsAt.getTime() + Math.max(1, b.durationMin) * 60_000 > now.getTime(),
      )
      .map((b) => ({
        startsAtIso: b.startsAt.toISOString(),
        durationMin: b.durationMin,
        postId: b.postId as string,
      })),
    ...workOrders
      .filter((wo) => {
        if (
          wo.postId == null ||
          wo.scheduledAt == null ||
          !woBusyStatuses.has(String(wo.status))
        ) {
          return false;
        }
        if (wo.scheduledAt > horizon || wo.scheduledAt < busyFrom) return false;
        const dur = Math.max(
          CLIENT_SLOT_SNAP_MIN,
          workOrderDuration(wo.lines),
        );
        return wo.scheduledAt.getTime() + dur * 60_000 > now.getTime();
      })
      .map((wo) => ({
        startsAtIso: (wo.scheduledAt as Date).toISOString(),
        durationMin: Math.max(
          CLIENT_SLOT_SNAP_MIN,
          workOrderDuration(wo.lines),
        ),
        postId: wo.postId as string,
      })),
  ];

  return (
    <div>
      <SectionTitle
        eyebrow="Запись"
        title="Онлайн-запись"
        description="Выберите одну или несколько услуг, день в календаре и время. Занятые слоты серые. Заявка — «Новая от клиента»: сразу в вашем списке и на графике администратора."
      />

      <ClientBookingForm
        phone={customer.phone}
        vehicles={customer.vehicles.map((v) => ({
          id: v.id,
          make: v.make,
          model: v.model,
          plate: v.plate,
          vehicleClassId: v.vehicleClassId,
          vehicleClass: v.vehicleClass
            ? { code: v.vehicleClass.code, name: v.vehicleClass.name }
            : null,
          modelNotInCatalog: v.modelNotInCatalog,
        }))}
        lowestClassId={lowestClass?.id ?? null}
        services={services.map((s) => ({
          id: s.id,
          name: s.name,
          priceRub: s.priceRub,
          durationMin: s.durationMin,
          classPrices: s.classPrices.map((p) => ({
            vehicleClassId: p.vehicleClassId,
            priceRub: p.priceRub,
          })),
        }))}
        posts={posts.map((p) => ({
          id: p.id,
          name: p.name,
          workStartHour: p.workStartHour,
          workEndHour: p.workEndHour,
        }))}
        busy={busy}
        shifts={staffShifts
          .filter((s): s is typeof s & { postId: string } => s.postId != null)
          .map((s) => ({
            postId: s.postId,
            startsAtIso: s.startsAt.toISOString(),
            endsAtIso: s.endsAt.toISOString(),
          }))}
      />
    </div>
  );
}
