import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ButtonLink, EmptyStub, SectionTitle } from "@/components/ui";
import { FormCard } from "@/components/forms";

export default async function ClientVehiclesPage() {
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

  return (
    <div>
      <SectionTitle
        eyebrow="Профиль"
        title="Мои автомобили"
        description="Данные автомобилей сохраняются в вашем профиле и подставляются при записи."
      />

      <div className="mb-4">
        <ButtonLink href="/client/vehicles/new">Добавить автомобиль</ButtonLink>
      </div>

      {!customer || customer.vehicles.length === 0 ? (
        <EmptyStub
          title="Автомобилей пока нет"
          description="Добавьте автомобиль с госномером, чтобы записываться онлайн."
        />
      ) : (
        <div className="grid max-w-xl gap-3">
          {customer.vehicles.map((v) => (
            <FormCard key={v.id}>
              <p className="brand-mark text-lg text-[var(--ink)]">
                {v.make} {v.model}
              </p>
              <p className="mt-1 text-sm font-semibold tracking-wide text-[var(--ink)]">
                {v.plate}
              </p>
              <p className="mt-1 text-sm text-[var(--ink-soft)]">
                {[v.year ? `${v.year} г.` : null, v.color]
                  .filter(Boolean)
                  .join(" · ") || "—"}
              </p>
              {v.modelNotInCatalog && !v.catalogModelId ? (
                <p className="mt-2 text-xs text-amber-800">
                  Марки/модели нет в справочнике — администратор уточнит
                  категорию, стоимость может измениться.
                </p>
              ) : null}
            </FormCard>
          ))}
        </div>
      )}
    </div>
  );
}
