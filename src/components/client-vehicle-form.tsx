"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import {
  addClientVehicle,
  type ClientVehicleState,
} from "@/app/actions/client-vehicles";
import { SubmitButton } from "@/components/ui";
import {
  Field,
  FormActions,
  FormCard,
  TextInput,
  TextSelect,
} from "@/components/forms";

const initialState: ClientVehicleState = { error: null };

export type CatalogMakeOption = {
  id: string;
  name: string;
  models: { id: string; name: string }[];
};

export function ClientVehicleForm({
  makes,
  returnTo,
  skipHref,
}: {
  makes: CatalogMakeOption[];
  returnTo?: string;
  skipHref?: string;
}) {
  const [state, action] = useActionState(addClientVehicle, initialState);
  const [makeId, setMakeId] = useState("");
  const [notInCatalog, setNotInCatalog] = useState(makes.length === 0);
  const models = makes.find((m) => m.id === makeId)?.models ?? [];

  return (
    <FormCard className="max-w-xl">
      <form action={action} className="space-y-4">
        {returnTo ? <input type="hidden" name="returnTo" value={returnTo} /> : null}

        {state.error ? (
          <p
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900"
            role="alert"
          >
            {state.error}
          </p>
        ) : null}

        {notInCatalog ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Марка" htmlFor="customMake">
              <TextInput
                id="customMake"
                name="customMake"
                required
                placeholder="Например, Zeekr"
              />
            </Field>
            <Field label="Модель" htmlFor="customModel">
              <TextInput
                id="customModel"
                name="customModel"
                required
                placeholder="Например, 001"
              />
            </Field>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Марка" htmlFor="makeId">
              <TextSelect
                id="makeId"
                value={makeId}
                required
                onChange={(e) => setMakeId(e.target.value)}
              >
                <option value="">Выберите марку</option>
                {makes.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </TextSelect>
            </Field>
            <Field label="Модель" htmlFor="modelId">
              <TextSelect
                id="modelId"
                name="modelId"
                required
                disabled={!makeId}
                defaultValue=""
                key={makeId}
              >
                <option value="">Выберите модель</option>
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </TextSelect>
            </Field>
          </div>
        )}

        <label className="flex cursor-pointer items-start gap-3 text-sm">
          <input
            type="checkbox"
            name="notInCatalog"
            checked={notInCatalog}
            onChange={(e) => setNotInCatalog(e.target.checked)}
            className="mt-1"
          />
          <span className="text-[var(--ink)]">
            Марки или модели нет в справочнике
            <span className="mt-0.5 block text-xs text-[var(--ink-soft)]">
              Укажите вручную. Стоимость услуг будет рассчитана по наименьшей
              категории и может измениться после уточнения администратором.
            </span>
          </span>
        </label>

        <Field label="Госномер" htmlFor="plate" hint="Обязателен для записи онлайн">
          <TextInput
            id="plate"
            name="plate"
            required
            placeholder="А123ВС777"
            className="uppercase"
            autoComplete="off"
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Год выпуска" htmlFor="year">
            <TextInput
              id="year"
              name="year"
              inputMode="numeric"
              placeholder="2020"
            />
          </Field>
          <Field label="Цвет" htmlFor="color">
            <TextInput id="color" name="color" placeholder="Чёрный" />
          </Field>
        </div>

        <FormActions>
          {skipHref ? (
            <Link
              href={skipHref}
              className="inline-flex items-center justify-center rounded-md border border-[var(--line)] px-5 py-3 text-sm font-semibold"
            >
              Пропустить
            </Link>
          ) : null}
          <SubmitButton className="sm:w-auto">Сохранить автомобиль</SubmitButton>
        </FormActions>
      </form>
    </FormCard>
  );
}
