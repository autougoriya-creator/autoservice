import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteVehicle, updateVehicle } from "@/app/actions/directories";
import { prisma } from "@/lib/prisma";
import {
  MANAGEMENT_ROLES,
  orgIdOf,
  requireStaffSession,
} from "@/lib/tenant";
import { SectionTitle, SubmitButton } from "@/components/ui";
import {
  Field,
  FormActions,
  FormCard,
  TextInput,
  TextSelect,
} from "@/components/forms";

export default async function VehicleEditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireStaffSession();
  const organizationId = orgIdOf(session);
  const { id } = await params;

  const [vehicle, customers, vehicleClasses] = await Promise.all([
    prisma.vehicle.findFirst({
      where: { id, organizationId },
      include: { vehicleClass: true },
    }),
    prisma.customer.findMany({
      where: { organizationId },
      orderBy: { name: "asc" },
    }),
    prisma.vehicleClass.findMany({
      where: { organizationId },
      orderBy: { sortOrder: "asc" },
    }),
  ]);

  if (!vehicle) notFound();

  return (
    <div className="max-w-xl space-y-8">
      <SectionTitle
        eyebrow="Справочник"
        title={`${vehicle.make} ${vehicle.model}`}
        description={`Госномер ${vehicle.plate}${
          vehicle.vehicleClass
            ? ` · класс ${vehicle.vehicleClass.code} (${vehicle.vehicleClass.name})`
            : ""
        }`}
      />

      {vehicle.modelNotInCatalog && !vehicle.catalogModelId ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Марка/модель указаны клиентом и отсутствуют в справочнике — цены по
          наименьшей категории.{" "}
          <Link href="/owner/catalog#pending" className="font-semibold underline">
            Внести в справочник и привязать
          </Link>
        </p>
      ) : null}

      <FormCard>
        <form action={updateVehicle} className="space-y-4">
          <input type="hidden" name="id" value={vehicle.id} />
          <Field label="Клиент" htmlFor="customerId">
            <TextSelect
              id="customerId"
              name="customerId"
              required
              defaultValue={vehicle.customerId}
            >
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </TextSelect>
          </Field>
          <Field
            label="Класс автомобиля"
            htmlFor="vehicleClassId"
            hint="От класса зависит цена услуг"
          >
            <TextSelect
              id="vehicleClassId"
              name="vehicleClassId"
              defaultValue={vehicle.vehicleClassId ?? ""}
            >
              <option value="">— без класса —</option>
              {vehicleClasses.map((vc) => (
                <option key={vc.id} value={vc.id}>
                  {vc.code} · {vc.name}
                </option>
              ))}
            </TextSelect>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Марка" htmlFor="make">
              <TextInput id="make" name="make" required defaultValue={vehicle.make} />
            </Field>
            <Field label="Модель" htmlFor="model">
              <TextInput id="model" name="model" required defaultValue={vehicle.model} />
            </Field>
          </div>
          <Field label="Госномер" htmlFor="plate">
            <TextInput
              id="plate"
              name="plate"
              required
              defaultValue={vehicle.plate}
              className="uppercase"
            />
          </Field>
          <Field label="Цвет" htmlFor="color">
            <TextInput id="color" name="color" defaultValue={vehicle.color ?? ""} />
          </Field>
          <FormActions>
            <SubmitButton className="sm:w-auto">Сохранить</SubmitButton>
          </FormActions>
        </form>
      </FormCard>

      <div className="flex items-center justify-between gap-3">
        <Link
          href={`/owner/work-orders/new?customerId=${vehicle.customerId}&vehicleId=${vehicle.id}`}
          className="text-sm font-semibold text-[var(--accent)]"
        >
          Создать заказ-наряд на это авто
        </Link>
        {MANAGEMENT_ROLES.includes(session.membership.role) ? (
          <form action={deleteVehicle}>
            <input type="hidden" name="id" value={vehicle.id} />
            <button
              type="submit"
              className="cursor-pointer text-sm font-semibold text-red-700 hover:underline"
            >
              Удалить
            </button>
          </form>
        ) : null}
      </div>
    </div>
  );
}
