import Link from "next/link";
import {
  createVehicleMake,
  createVehicleModel,
  deleteVehicleMake,
  deleteVehicleModel,
  importStarterVehicleCatalog,
  resolveVehicleInCatalog,
  updateVehicleModel,
} from "@/app/actions/vehicle-catalog";
import { prisma } from "@/lib/prisma";
import { orgIdOf, requireManagementSession } from "@/lib/tenant";
import { formatDateTime } from "@/lib/format";
import { SectionTitle, SubmitButton } from "@/components/ui";
import { Field, FormCard, TextInput, TextSelect } from "@/components/forms";

function ClassSelect({
  id,
  classes,
  defaultValue,
  required,
}: {
  id?: string;
  classes: { id: string; code: string; name: string }[];
  defaultValue?: string | null;
  required?: boolean;
}) {
  return (
    <TextSelect
      id={id}
      name="vehicleClassId"
      required={required}
      defaultValue={defaultValue ?? ""}
    >
      <option value="">{required ? "Выберите категорию" : "— без категории —"}</option>
      {classes.map((c) => (
        <option key={c.id} value={c.id}>
          {c.code} · {c.name}
        </option>
      ))}
    </TextSelect>
  );
}

export default async function VehicleCatalogPage() {
  const session = await requireManagementSession();
  const organizationId = orgIdOf(session);

  const [makes, classes, pending] = await Promise.all([
    prisma.vehicleMake.findMany({
      where: { organizationId },
      orderBy: { name: "asc" },
      include: {
        models: { orderBy: { name: "asc" }, include: { _count: { select: { vehicles: true } } } },
      },
    }),
    prisma.vehicleClass.findMany({
      where: { organizationId },
      orderBy: { sortOrder: "asc" },
    }),
    prisma.vehicle.findMany({
      where: { organizationId, modelNotInCatalog: true, catalogModelId: null },
      include: {
        customer: true,
        bookings: {
          where: { workOrderId: null, startsAt: { gte: new Date() } },
          orderBy: { startsAt: "asc" },
          select: { id: true, startsAt: true, priceMayChange: true },
        },
      },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  const modelCount = makes.reduce((n, m) => n + m.models.length, 0);

  return (
    <div className="max-w-4xl">
      <SectionTitle
        eyebrow="Справочник"
        title="Марки и модели авто"
        description="Каждой модели назначается категория (класс авто) — от неё зависит цена услуг. Клиенты выбирают марку и модель из этого списка."
      />

      {pending.length > 0 ? (
        <section id="pending" className="mb-8">
          <h2 className="brand-mark mb-3 text-lg">
            Авто клиентов не из справочника ({pending.length})
          </h2>
          <p className="mb-3 text-sm text-[var(--ink-soft)]">
            Клиент указал марку/модель вручную. Внесите их в справочник с
            категорией — авто будет привязано, а цены будущих записей
            пересчитаются.
          </p>
          <div className="space-y-3">
            {pending.map((v) => (
              <FormCard key={v.id}>
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-semibold text-[var(--ink)]">
                    {v.plate} ·{" "}
                    <Link
                      href={`/owner/clients/${v.customerId}`}
                      className="text-[var(--accent)]"
                    >
                      {v.customer.name}
                    </Link>
                  </p>
                  <p className="text-xs text-[var(--ink-soft)]">
                    Указано клиентом: {v.make} {v.model}
                    {v.bookings.length > 0
                      ? ` · записей впереди: ${v.bookings.length} (${formatDateTime(v.bookings[0].startsAt)})`
                      : ""}
                  </p>
                </div>
                <form
                  action={resolveVehicleInCatalog}
                  className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end"
                >
                  <input type="hidden" name="vehicleId" value={v.id} />
                  <Field label="Марка" htmlFor={`pm-${v.id}`}>
                    <TextInput
                      id={`pm-${v.id}`}
                      name="make"
                      required
                      defaultValue={v.make}
                      list="catalog-makes"
                    />
                  </Field>
                  <Field label="Модель" htmlFor={`pmo-${v.id}`}>
                    <TextInput
                      id={`pmo-${v.id}`}
                      name="model"
                      required
                      defaultValue={v.model}
                    />
                  </Field>
                  <Field label="Категория" htmlFor={`pc-${v.id}`}>
                    <ClassSelect id={`pc-${v.id}`} classes={classes} required />
                  </Field>
                  <SubmitButton className="sm:w-auto">Внести и привязать</SubmitButton>
                </form>
              </FormCard>
            ))}
          </div>
          <datalist id="catalog-makes">
            {makes.map((m) => (
              <option key={m.id} value={m.name} />
            ))}
          </datalist>
        </section>
      ) : null}

      <section className="mb-6">
        <FormCard>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <form action={createVehicleMake} className="flex flex-1 flex-wrap items-end gap-3">
              <div className="min-w-[200px] flex-1">
                <Field label="Новая марка" htmlFor="make-name">
                  <TextInput id="make-name" name="name" required placeholder="Toyota" />
                </Field>
              </div>
              <SubmitButton className="sm:w-auto">Добавить марку</SubmitButton>
            </form>
            <form action={importStarterVehicleCatalog}>
              <SubmitButton variant="ghost" className="sm:w-auto">
                Загрузить типовой справочник
              </SubmitButton>
            </form>
          </div>
          <p className="mt-3 text-xs text-[var(--ink-soft)]">
            Марок: {makes.length} · моделей: {modelCount} · категорий: {classes.length}.
            Типовой справочник добавляет только отсутствующие позиции; категории
            распределяются по классам вашей мойки.
          </p>
        </FormCard>
      </section>

      <div className="space-y-3">
        {makes.map((make) => (
          <details
            key={make.id}
            className="rounded-xl border border-[var(--line)] bg-white/85 p-4"
          >
            <summary className="cursor-pointer text-sm font-semibold text-[var(--ink)]">
              {make.name}{" "}
              <span className="font-normal text-[var(--ink-soft)]">
                · моделей: {make.models.length}
              </span>
            </summary>

            <div className="mt-4 space-y-2">
              {make.models.map((model) => (
                <div
                  key={model.id}
                  className="flex flex-wrap items-center gap-2 border-b border-[var(--line)] pb-2"
                >
                  <form
                    action={updateVehicleModel}
                    className="flex flex-1 flex-wrap items-center gap-2"
                  >
                    <input type="hidden" name="id" value={model.id} />
                    <TextInput
                      name="name"
                      defaultValue={model.name}
                      aria-label={`Модель ${make.name}`}
                      className="max-w-[220px] !py-2"
                    />
                    <div className="min-w-[200px]">
                      <ClassSelect
                        classes={classes}
                        defaultValue={model.vehicleClassId}
                      />
                    </div>
                    <SubmitButton variant="ghost" className="sm:w-auto !py-2">
                      Сохранить
                    </SubmitButton>
                    <span className="text-xs text-[var(--ink-soft)]">
                      авто: {model._count.vehicles}
                    </span>
                  </form>
                  <form action={deleteVehicleModel}>
                    <input type="hidden" name="id" value={model.id} />
                    <button
                      type="submit"
                      className="text-sm font-semibold text-red-700"
                    >
                      Удалить
                    </button>
                  </form>
                </div>
              ))}

              <form
                action={createVehicleModel}
                className="flex flex-wrap items-center gap-2 pt-2"
              >
                <input type="hidden" name="makeId" value={make.id} />
                <TextInput
                  name="name"
                  required
                  placeholder="Новая модель"
                  aria-label={`Новая модель ${make.name}`}
                  className="max-w-[220px] !py-2"
                />
                <div className="min-w-[200px]">
                  <ClassSelect classes={classes} />
                </div>
                <SubmitButton className="sm:w-auto !py-2">Добавить модель</SubmitButton>
              </form>

              <form action={deleteVehicleMake} className="pt-2">
                <input type="hidden" name="id" value={make.id} />
                <button type="submit" className="text-sm font-semibold text-red-700">
                  Удалить марку со всеми моделями
                </button>
              </form>
            </div>
          </details>
        ))}
      </div>
    </div>
  );
}
