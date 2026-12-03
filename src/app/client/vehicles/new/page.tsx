import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ClientVehicleForm } from "@/components/client-vehicle-form";
import { SectionTitle } from "@/components/ui";

export default async function NewClientVehiclePage({
  searchParams,
}: {
  searchParams: Promise<{ returnTo?: string; welcome?: string }>;
}) {
  const session = await requireSession(["CLIENT"]);
  const orgId = session.membership.organization.id;
  const { returnTo, welcome } = await searchParams;

  const makes = await prisma.vehicleMake.findMany({
    where: { organizationId: orgId, models: { some: {} } },
    orderBy: { name: "asc" },
    include: { models: { orderBy: { name: "asc" } } },
  });

  return (
    <div>
      <SectionTitle
        eyebrow="Профиль"
        title={welcome ? "Добавьте ваш автомобиль" : "Новый автомобиль"}
        description="Выберите марку и модель из справочника или укажите вручную, если их нет в списке. Госномер обязателен для записи онлайн."
      />
      <ClientVehicleForm
        makes={makes.map((m) => ({
          id: m.id,
          name: m.name,
          models: m.models.map((x) => ({ id: x.id, name: x.name })),
        }))}
        returnTo={returnTo === "/client/book" ? returnTo : undefined}
        skipHref={welcome ? "/client" : "/client/vehicles"}
      />
    </div>
  );
}
