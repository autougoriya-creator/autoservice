import Link from "next/link";
import {
  createOrgStaffUser,
  upsertStaffProfile,
} from "@/app/actions/staff";
import { prisma } from "@/lib/prisma";
import { requireOrgFeatures } from "@/lib/org-features";
import { orgIdOf, requireOwnerSession } from "@/lib/tenant";
import { payModeLabel } from "@/lib/payroll";
import { formatRub } from "@/lib/format";
import { ButtonLink, SectionTitle, StatusPill, SubmitButton } from "@/components/ui";
import {
  DataTable,
  Field,
  FormActions,
  FormCard,
  TextInput,
  TextSelect,
  Toolbar,
} from "@/components/forms";

export default async function StaffPage() {
  const session = await requireOwnerSession();
  const organizationId = orgIdOf(session);
  const features = await requireOrgFeatures(organizationId);

  const [profiles, staffUsers, assignments] = await Promise.all([
    prisma.staffProfile.findMany({
      where: { organizationId },
      include: { user: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.membership.findMany({
      where: { organizationId, role: { in: ["STAFF", "ADMIN"] } },
      include: { user: true },
      orderBy: { role: "asc" },
    }),
    prisma.postAssignment.findMany({
      where: { organizationId, activeTo: null },
      include: {
        post: true,
        staffProfile: { include: { user: true } },
      },
    }),
  ]);

  const profiledUserIds = new Set(profiles.map((p) => p.userId));
  const unprofiled = staffUsers.filter((m) => !profiledUserIds.has(m.userId));
  const roleByUserId = new Map(staffUsers.map((m) => [m.userId, m.role]));
  const showPayroll = features.staffPayroll;

  return (
    <div className="space-y-10">
      <SectionTitle
        eyebrow="Персонал"
        title={showPayroll ? "Сотрудники и оплата" : "Сотрудники"}
        description={
          showPayroll
            ? "Мойщики и слесари — смены на постах в «График». Оплата и бонусы админу — в «Учёт», если модули включены."
            : "Мойщики и слесари — смены на постах в «График». Учёт зарплаты выключен в настройках учёта."
        }
      />

      <Toolbar>
        <p className="text-sm text-[var(--ink-soft)]">
          Профилей: {profiles.length}
        </p>
        <ButtonLink href="/owner/schedule" variant="ghost">
          График смен
        </ButtonLink>
        <ButtonLink href="/owner/posts" variant="ghost">
          Посты
        </ButtonLink>
        <ButtonLink href="/owner/accounting" variant="ghost">
          Учёт
        </ButtonLink>
        {showPayroll || features.adminUpsellBonus ? (
          <ButtonLink href="/owner/pnl" variant="ghost">
            Экономика
          </ButtonLink>
        ) : null}
      </Toolbar>

      <DataTable
        headers={
          showPayroll
            ? ["Сотрудник", "Должность", "Оплата", "Посты (из графика)", ""]
            : ["Сотрудник", "Должность", "Посты (из графика)", ""]
        }
      >
        {profiles.map((p) => {
          const isAdminProfile = roleByUserId.get(p.userId) === "ADMIN";
          const myAssignments = isAdminProfile
            ? []
            : assignments.filter((a) => a.staffProfileId === p.id);
          return (
            <tr key={p.id}>
              <td className="px-4 py-3">
                <p className="font-medium text-[var(--ink)]">{p.user.name}</p>
                <p className="text-xs text-[var(--ink-soft)]">{p.user.email}</p>
              </td>
              <td className="px-4 py-3 text-[var(--ink-soft)]">{p.title}</td>
              {showPayroll ? (
                <td className="px-4 py-3">
                  <StatusPill tone={p.payMode === "SALARY" ? "warn" : "ok"}>
                    {payModeLabel(p.payMode)}
                  </StatusPill>
                  <p className="mt-1 text-xs text-[var(--ink-soft)]">
                    {p.payMode === "SALARY"
                      ? formatRub(p.salaryRub) + " / мес"
                      : `${p.dealPercent}% от доли поста`}
                  </p>
                </td>
              ) : null}
              <td className="px-4 py-3 text-[var(--ink-soft)]">
                {isAdminProfile
                  ? "без поста"
                  : myAssignments.length === 0
                    ? "—"
                    : myAssignments
                        .map((a) =>
                          showPayroll
                            ? `${a.post.name} (${a.sharePercent}%)`
                            : a.post.name,
                        )
                        .join(", ")}
              </td>
              <td className="px-4 py-3 text-right">
                <Link
                  href={`/owner/staff/${p.id}`}
                  className="text-sm font-semibold text-[var(--accent)]"
                >
                  Настроить
                </Link>
              </td>
            </tr>
          );
        })}
      </DataTable>

      <FormCard>
        <h2 className="brand-mark mb-2 text-lg">Новый сотрудник</h2>
        <p className="mb-4 text-sm text-[var(--ink-soft)]">
          Создаёт вход (email + пароль) и профиль для графика. Смены — в
          «График».
        </p>
        <form
          action={createOrgStaffUser}
          className="grid gap-4 md:grid-cols-2"
        >
          <Field label="Имя" htmlFor="new-staff-name">
            <TextInput
              id="new-staff-name"
              name="name"
              required
              placeholder="Сергей Мойщиков"
            />
          </Field>
          <Field label="Email (логин)" htmlFor="new-staff-email">
            <TextInput
              id="new-staff-email"
              name="email"
              type="email"
              required
              placeholder="washer@sever.local"
              autoComplete="off"
            />
          </Field>
          <Field label="Пароль" htmlFor="new-staff-password">
            <TextInput
              id="new-staff-password"
              name="password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
            />
          </Field>
          <Field label="Роль" htmlFor="new-staff-role">
            <TextSelect id="new-staff-role" name="role" defaultValue="STAFF">
              <option value="STAFF">Сотрудник (посты / смены)</option>
              <option value="ADMIN">Администратор (без поста)</option>
            </TextSelect>
          </Field>
          <Field label="Должность" htmlFor="new-staff-title">
            <TextInput
              id="new-staff-title"
              name="title"
              defaultValue="Мойщик"
              placeholder="Мойщик / Слесарь"
            />
          </Field>
          {showPayroll ? (
            <Field label="Режим оплаты" htmlFor="new-staff-pay">
              <TextSelect id="new-staff-pay" name="payMode" defaultValue="DEAL">
                <option value="DEAL">Сделка — %</option>
                <option value="SALARY">Оклад</option>
              </TextSelect>
            </Field>
          ) : (
            <input type="hidden" name="payMode" value="DEAL" />
          )}
          <div className="md:col-span-2">
            <FormActions>
              <SubmitButton className="sm:w-auto">
                Создать сотрудника
              </SubmitButton>
            </FormActions>
          </div>
        </form>
      </FormCard>

      <FormCard className="max-w-xl">
        <h2 className="brand-mark mb-4 text-lg">Профиль сотрудника</h2>
        <p className="mb-4 text-xs text-[var(--ink-soft)]">
          Смены и посты назначаются только в{" "}
          <Link
            href="/owner/schedule"
            className="font-semibold text-[var(--accent)]"
          >
            графике работы
          </Link>
          {showPayroll ? ". Доли % — в карточках постов." : "."}
        </p>
        <form action={upsertStaffProfile} className="space-y-4">
          <Field label="Пользователь (сотрудник или админ)" htmlFor="userId">
            <TextSelect id="userId" name="userId" required>
              <option value="">Выберите…</option>
              {staffUsers.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.user.name} · {m.role === "ADMIN" ? "админ" : "сотрудник"} ·{" "}
                  {m.user.email}
                  {profiledUserIds.has(m.userId) ? " (есть профиль)" : ""}
                </option>
              ))}
            </TextSelect>
          </Field>
          <Field label="Должность" htmlFor="title">
            <TextInput
              id="title"
              name="title"
              defaultValue="Мойщик"
              placeholder="Мойщик / Слесарь"
            />
          </Field>
          {showPayroll ? (
            <>
              <Field label="Режим оплаты" htmlFor="payMode">
                <TextSelect id="payMode" name="payMode" defaultValue="DEAL">
                  <option value="DEAL">Сделка — % от заказ-наряда</option>
                  <option value="SALARY">Оклад — фиксированная ЗП</option>
                </TextSelect>
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="% сделки" htmlFor="dealPercent">
                  <TextInput
                    id="dealPercent"
                    name="dealPercent"
                    inputMode="numeric"
                    defaultValue="30"
                  />
                </Field>
                <Field label="Оклад, ₽/мес" htmlFor="salaryRub">
                  <TextInput
                    id="salaryRub"
                    name="salaryRub"
                    inputMode="numeric"
                    defaultValue="0"
                  />
                </Field>
              </div>
            </>
          ) : (
            <>
              <input type="hidden" name="payMode" value="DEAL" />
              <input type="hidden" name="dealPercent" value="30" />
              <input type="hidden" name="salaryRub" value="0" />
            </>
          )}
          <FormActions>
            <SubmitButton className="sm:w-auto">Сохранить профиль</SubmitButton>
          </FormActions>
        </form>
        {unprofiled.length > 0 ? (
          <p className="mt-3 text-xs text-[var(--ink-soft)]">
            Без профиля: {unprofiled.map((m) => m.user.name).join(", ")}
          </p>
        ) : null}
      </FormCard>
    </div>
  );
}
