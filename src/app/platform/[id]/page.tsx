import Link from "next/link";
import { notFound } from "next/navigation";
import { PLATFORM_ORG_SLUG } from "@/lib/auth";
import {
  BILLING_PLAN_LABEL,
  accessUntil,
  formatRuDate,
  isBillingPlan,
  subscriptionLabel,
  subscriptionPhase,
} from "@/lib/billing";
import {
  PROTECTED_WASH_SLUGS,
  archiveDaysLeft,
  archiveDeleteAfter,
  canDeleteArchived,
} from "@/lib/org-archive";
import { prisma } from "@/lib/prisma";
import { StatusPill } from "@/components/ui";
import { PlatformMarkPaidForm } from "@/components/platform-mark-paid-form";
import {
  ArchiveWashForm,
  DeleteWashForm,
  DeleteWashNowForm,
  OwnerInviteForm,
  OwnerNameForm,
  RestoreWashForm,
  TrialForm,
} from "@/components/platform-wash-forms";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-2 border-b border-[var(--line)] py-2 text-sm last:border-0">
      <dt className="text-[var(--ink-soft)]">{label}</dt>
      <dd className="font-medium text-[var(--ink)]">{children}</dd>
    </div>
  );
}

export default async function PlatformWashCardPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    created?: string;
    invite?: string;
    invitePreview?: string;
  }>;
}) {
  const { id } = await params;
  const q = await searchParams;
  const wash = await prisma.organization.findUnique({
    where: { id },
    include: {
      memberships: {
        where: { role: "OWNER" },
        include: { user: true },
        orderBy: { createdAt: "asc" },
      },
      _count: {
        select: {
          posts: true,
          customers: true,
          memberships: true,
          workOrders: true,
          bookings: true,
        },
      },
    },
  });
  if (!wash || wash.slug === PLATFORM_ORG_SLUG) notFound();

  const staffCount = await prisma.membership.count({
    where: { organizationId: wash.id, role: { in: ["ADMIN", "STAFF"] } },
  });

  const phase = subscriptionPhase(wash);
  const until = accessUntil(wash);
  const tone =
    phase === "expired" ? "warn" : phase === "trial" ? "warn" : "ok";
  const archivedAt = wash.archivedAt;
  const protectedWash = PROTECTED_WASH_SLUGS.has(wash.slug);
  const planLabel =
    wash.billingPlan && isBillingPlan(wash.billingPlan)
      ? BILLING_PLAN_LABEL[wash.billingPlan]
      : null;

  return (
    <div className="space-y-8">
      <div>
        <Link
          href="/platform"
          className="text-xs font-semibold text-[var(--accent)]"
        >
          ← Все мойки
        </Link>
        <h1 className="brand-mark mt-2 text-3xl text-[var(--ink)]">
          {wash.name}
        </h1>
        <p className="mt-1 text-sm text-[var(--ink-soft)]">
          <span className="font-mono">{wash.slug}</span> ·{" "}
          <a
            className="font-semibold text-[var(--accent)]"
            href={`https://${wash.slug}.washcore.ru`}
          >
            {wash.slug}.washcore.ru
          </a>
        </p>
      </div>

      {q.created || q.invite ? (
        <div
          role="status"
          className="space-y-2 rounded-md border border-[var(--line)] bg-[var(--teal-soft)]/50 px-4 py-3 text-sm text-[var(--ink)]"
        >
          <p>
            {q.invite === "smtp"
              ? "Мойка создана. Письмо владельцу отправлено."
              : "Мойка создана. Письмо поставлено в очередь / предпросмотр ссылки:"}
          </p>
          {q.invitePreview ? (
            <p className="break-all text-xs">
              <a
                href={q.invitePreview}
                className="font-semibold text-[var(--accent)]"
              >
                {q.invitePreview}
              </a>
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-lg border border-[var(--line)] bg-white/80 p-5">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-[0.12em] text-[var(--ink-soft)]">
            Свод
          </h2>
          <dl>
            {archivedAt ? (
              <>
                <Row label="Статус">
                  <StatusPill tone="warn">В архиве</StatusPill>
                </Row>
                <Row label="В архиве с">{formatRuDate(archivedAt)}</Row>
                <Row label="Удаление">
                  {canDeleteArchived(archivedAt)
                    ? "можно удалить"
                    : `с ${formatRuDate(archiveDeleteAfter(archivedAt))} (осталось ${archiveDaysLeft(archivedAt)} дн.)`}
                </Row>
              </>
            ) : (
              <>
                <Row label="Подписка">
                  <StatusPill tone={tone}>{subscriptionLabel(phase)}</StatusPill>
                </Row>
                <Row label="Доступ до">
                  {phase === "showcase" ? "всегда" : formatRuDate(until)}
                </Row>
              </>
            )}
            <Row label="Пробный период до">{formatRuDate(wash.trialEndsAt)}</Row>
            <Row label="Оплачено до">
              {formatRuDate(wash.paidUntil)}
              {planLabel ? ` (${planLabel})` : ""}
            </Row>
            <Row label="Создана">{formatRuDate(wash.createdAt)}</Row>
            <Row label="Посты">{wash._count.posts}</Row>
            <Row label="Сотрудники (админы и мойщики)">{staffCount}</Row>
            <Row label="Клиенты">{wash._count.customers}</Row>
            <Row label="Заказ-наряды">{wash._count.workOrders}</Row>
            <Row label="Записи">{wash._count.bookings}</Row>
          </dl>
        </section>

        {wash.slug !== "demo" && !archivedAt ? (
          <section className="space-y-5 rounded-lg border border-[var(--line)] bg-white/80 p-5">
            <h2 className="text-sm font-semibold uppercase tracking-[0.12em] text-[var(--ink-soft)]">
              Подписка
            </h2>
            <TrialForm orgId={wash.id} />
            <div>
              <p className="mb-2 text-xs font-semibold text-[var(--ink-soft)]">
                Отметить оплату
              </p>
              <PlatformMarkPaidForm orgId={wash.id} orgName={wash.name} />
            </div>
          </section>
        ) : null}
      </div>

      {!protectedWash ? (
        <section className="space-y-4 rounded-lg border border-[var(--line)] bg-white/80 p-5">
          <h2 className="text-sm font-semibold uppercase tracking-[0.12em] text-[var(--ink-soft)]">
            Архив
          </h2>
          {archivedAt ? (
            <div className="flex flex-wrap items-start gap-6">
              <RestoreWashForm orgId={wash.id} />
              {canDeleteArchived(archivedAt) ? (
                <DeleteWashForm orgId={wash.id} slug={wash.slug} />
              ) : null}
            </div>
          ) : (
            <ArchiveWashForm orgId={wash.id} orgName={wash.name} />
          )}
        </section>
      ) : null}

      {!protectedWash ? (
        <section className="space-y-3 rounded-lg border border-red-200 bg-white/80 p-5">
          <h2 className="text-sm font-semibold uppercase tracking-[0.12em] text-red-700">
            Удаление
          </h2>
          <p className="text-xs text-[var(--ink-soft)]">
            Полное каскадное удаление сразу, без года в архиве. Действие
            безвозвратное.
          </p>
          <DeleteWashNowForm orgId={wash.id} orgName={wash.name} />
        </section>
      ) : null}

      <section className="space-y-5 rounded-lg border border-[var(--line)] bg-white/80 p-5">
        <h2 className="text-sm font-semibold uppercase tracking-[0.12em] text-[var(--ink-soft)]">
          Владелец
        </h2>
        {wash.memberships.length === 0 ? (
          <p className="text-sm text-[var(--ink-soft)]">
            У мойки нет владельца.
          </p>
        ) : (
          wash.memberships.map((m) => (
            <div
              key={m.id}
              className="space-y-4 border-b border-[var(--line)] pb-5 last:border-0 last:pb-0"
            >
              <p className="text-sm text-[var(--ink)]">
                <span className="font-semibold">{m.user.name}</span> ·{" "}
                <span className="font-mono text-xs">{m.user.email}</span>
                {m.user.passwordHash ? "" : " · пароль не задан"}
              </p>
              <div className="grid gap-6 sm:grid-cols-2">
                <OwnerNameForm
                  key={m.user.name}
                  orgId={wash.id}
                  userId={m.userId}
                  name={m.user.name}
                />
                <OwnerInviteForm orgId={wash.id} userId={m.userId} />
              </div>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
