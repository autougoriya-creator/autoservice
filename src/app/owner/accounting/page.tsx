import {
  updateAdminUpsellBonusPercent,
  updateClientLoyaltyEarnPercent,
  updateOrgFeatureFlag,
} from "@/app/actions/accounting";
import { FeatureToggleForm } from "@/components/feature-toggle-form";
import {
  Field,
  FormActions,
  FormCard,
  TextInput,
} from "@/components/forms";
import { SectionTitle, SubmitButton } from "@/components/ui";
import {
  ORG_FEATURE_META,
  requireOrgFeatures,
  type OrgFeatureKey,
} from "@/lib/org-features";
import { orgIdOf, requireOwnerSession } from "@/lib/tenant";

const FEATURE_ORDER: OrgFeatureKey[] = [
  "staffPayroll",
  "clientLoyalty",
  "warehouse",
  "adminUpsellBonus",
];

export default async function AccountingSettingsPage() {
  const session = await requireOwnerSession();
  const organizationId = orgIdOf(session);
  const features = await requireOrgFeatures(organizationId);

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <SectionTitle
        eyebrow="Учёт"
        title="Настройки учёта"
        description="Включайте только нужные модули. Выключенный функционал скрывается из меню и не участвует в расчётах."
      />

      <div className="space-y-4">
        {FEATURE_ORDER.map((key) => {
          const meta = ORG_FEATURE_META[key];
          const enabled =
            key === "staffPayroll"
              ? features.staffPayroll
              : key === "clientLoyalty"
                ? features.clientLoyalty
                : key === "warehouse"
                  ? features.warehouse
                  : features.adminUpsellBonus;
          return (
            <FeatureToggleForm
              key={key}
              feature={key}
              enabled={enabled}
              title={meta.title}
              description={meta.description}
              action={updateOrgFeatureFlag}
            />
          );
        })}
      </div>

      {features.adminUpsellBonus ? (
        <FormCard>
          <h2 className="brand-mark mb-2 text-lg">
            Процент бонуса администратору
          </h2>
          <p className="mb-4 text-sm text-[var(--ink-soft)]">
            Доля от суммы допродаж в закрытых ЗН за смену администратора (после
            самозаписи клиента на одну услугу).
          </p>
          <form
            action={updateAdminUpsellBonusPercent}
            className="flex flex-wrap items-end gap-4"
          >
            <Field label="% от допродаж" htmlFor="adminUpsellBonusPercent">
              <TextInput
                id="adminUpsellBonusPercent"
                name="adminUpsellBonusPercent"
                inputMode="numeric"
                defaultValue={String(features.adminUpsellBonusPercent)}
                className="w-28"
              />
            </Field>
            <FormActions>
              <SubmitButton className="sm:w-auto">Сохранить %</SubmitButton>
            </FormActions>
          </form>
        </FormCard>
      ) : null}

      {features.clientLoyalty ? (
        <FormCard>
          <h2 className="brand-mark mb-2 text-lg">
            Начисление клиентских бонусов
          </h2>
          <p className="mb-4 text-sm text-[var(--ink-soft)]">
            Процент от суммы закрытого заказ-наряда зачисляется на бонусный
            баланс клиента.
          </p>
          <form
            action={updateClientLoyaltyEarnPercent}
            className="flex flex-wrap items-end gap-4"
          >
            <Field label="% от суммы ЗН" htmlFor="clientLoyaltyEarnPercent">
              <TextInput
                id="clientLoyaltyEarnPercent"
                name="clientLoyaltyEarnPercent"
                inputMode="numeric"
                defaultValue={String(features.clientLoyaltyEarnPercent)}
                className="w-28"
              />
            </Field>
            <FormActions>
              <SubmitButton className="sm:w-auto">Сохранить %</SubmitButton>
            </FormActions>
          </form>
        </FormCard>
      ) : null}
    </div>
  );
}
