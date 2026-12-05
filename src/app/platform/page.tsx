import Link from "next/link";
import { PLATFORM_ORG_SLUG } from "@/lib/auth";
import {
  accessUntil,
  formatRuDate,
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
import { ButtonLink } from "@/components/ui";
import { PlatformMarkPaidForm } from "@/components/platform-mark-paid-form";
import {
  ArchiveWashForm,
  DeleteWashNowForm,
  RestoreWashForm,
} from "@/components/platform-wash-forms";

const tabClass = (active: boolean) =>
  `rounded-md px-3 py-1.5 text-sm font-semibold ${
    active
      ? "bg-[var(--ink)] text-white"
      : "border border-[var(--line)] bg-white/70 text-[var(--ink)] hover:bg-white"
  }`;

export default async function PlatformHomePage({
  searchParams,
}: {
  searchParams: Promise<{ created?: string; tab?: string; deleted?: string }>;
}) {
  const params = await searchParams;
  const archiveTab = params.tab === "archive";

  const [washes, activeCount, archivedCount] = await Promise.all([
    prisma.organization.findMany({
      where: {
        slug: { not: PLATFORM_ORG_SLUG },
        archivedAt: archiveTab ? { not: null } : null,
      },
      orderBy: archiveTab ? { archivedAt: "desc" } : { createdAt: "desc" },
    }),
    prisma.organization.count({
      where: { slug: { not: PLATFORM_ORG_SLUG }, archivedAt: null },
    }),
    prisma.organization.count({
      where: { slug: { not: PLATFORM_ORG_SLUG }, archivedAt: { not: null } },
    }),
  ]);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">
            Платформа
          </p>
          <h1 className="brand-mark mt-2 text-3xl text-[var(--ink)]">Мойки</h1>
        </div>
        <ButtonLink href="/platform/new">Новая мойка</ButtonLink>
      </div>

      <nav className="flex flex-wrap gap-2" aria-label="Фильтр моек">
        <Link href="/platform" className={tabClass(!archiveTab)}>
          Активные ({activeCount})
        </Link>
        <Link href="/platform?tab=archive" className={tabClass(archiveTab)}>
          Архив ({archivedCount})
        </Link>
      </nav>

      {params.created ? (
        <p
          role="status"
          className="rounded-md border border-[var(--line)] bg-[var(--teal-soft)]/50 px-4 py-3 text-sm text-[var(--ink)]"
        >
          Мойка «{params.created}» создана:{" "}
          <a
            className="font-semibold text-[var(--accent)]"
            href={`https://${params.created}.washcore.ru`}
          >
            {params.created}.washcore.ru
          </a>
        </p>
      ) : null}

      {params.deleted ? (
        <p
          role="status"
          className="rounded-md border border-[var(--line)] bg-[var(--teal-soft)]/50 px-4 py-3 text-sm text-[var(--ink)]"
        >
          Мойка удалена.
        </p>
      ) : null}

      <div className="overflow-x-auto rounded-lg border border-[var(--line)] bg-white/80">
        {archiveTab ? (
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-[var(--line)] text-xs uppercase tracking-[0.12em] text-[var(--ink-soft)]">
              <tr>
                <th className="px-4 py-3">Название</th>
                <th className="px-4 py-3">Slug</th>
                <th className="px-4 py-3">В архиве с</th>
                <th className="px-4 py-3">Удаление</th>
                <th className="px-4 py-3">Действия</th>
              </tr>
            </thead>
            <tbody>
              {washes.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-8 text-center text-[var(--ink-soft)]"
                  >
                    Архив пуст.
                  </td>
                </tr>
              ) : (
                washes.map((w) => {
                  const archivedAt = w.archivedAt as Date;
                  const deletable = canDeleteArchived(archivedAt);
                  return (
                    <tr
                      key={w.id}
                      className="border-b border-[var(--line)] last:border-0"
                    >
                      <td className="px-4 py-3 font-medium text-[var(--ink)]">
                        <Link
                          href={`/platform/${w.id}`}
                          className="text-[var(--accent)] hover:underline"
                        >
                          {w.name}
                        </Link>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">{w.slug}</td>
                      <td className="px-4 py-3">{formatRuDate(archivedAt)}</td>
                      <td className="px-4 py-3 text-[var(--ink-soft)]">
                        {deletable
                          ? "можно удалить"
                          : `с ${formatRuDate(archiveDeleteAfter(archivedAt))} (осталось ${archiveDaysLeft(archivedAt)} дн.)`}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-start gap-3">
                          <RestoreWashForm orgId={w.id} compact />
                          {!PROTECTED_WASH_SLUGS.has(w.slug) ? (
                            <DeleteWashNowForm
                              orgId={w.id}
                              orgName={w.name}
                              compact
                            />
                          ) : null}
                          <Link
                            href={`/platform/${w.id}`}
                            className="py-1.5 text-xs font-semibold text-[var(--accent)]"
                          >
                            Открыть
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        ) : (
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-[var(--line)] text-xs uppercase tracking-[0.12em] text-[var(--ink-soft)]">
              <tr>
                <th className="px-4 py-3">Название</th>
                <th className="px-4 py-3">Slug</th>
                <th className="px-4 py-3">Статус</th>
                <th className="px-4 py-3">До</th>
                <th className="px-4 py-3">Ссылка</th>
                <th className="px-4 py-3">Оплата</th>
                <th className="px-4 py-3">Карточка</th>
                <th className="px-4 py-3">Архив</th>
                <th className="px-4 py-3">Удалить</th>
              </tr>
            </thead>
            <tbody>
              {washes.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="px-4 py-8 text-center text-[var(--ink-soft)]"
                  >
                    Пока нет моек.{" "}
                    <Link
                      href="/platform/new"
                      className="font-semibold text-[var(--accent)]"
                    >
                      Создать первую
                    </Link>
                  </td>
                </tr>
              ) : (
                washes.map((w) => {
                  const phase = subscriptionPhase(w);
                  return (
                    <tr
                      key={w.id}
                      className="border-b border-[var(--line)] last:border-0"
                    >
                      <td className="px-4 py-3 font-medium text-[var(--ink)]">
                        <Link
                          href={`/platform/${w.id}`}
                          className="text-[var(--accent)] hover:underline"
                        >
                          {w.name}
                        </Link>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">{w.slug}</td>
                      <td className="px-4 py-3">
                        <span
                          className={
                            phase === "expired"
                              ? "font-semibold text-red-700"
                              : phase === "trial"
                                ? "font-semibold text-[var(--warn)]"
                                : "font-semibold text-[var(--accent-deep)]"
                          }
                        >
                          {subscriptionLabel(phase)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[var(--ink-soft)]">
                        {phase === "showcase"
                          ? "всегда"
                          : formatRuDate(accessUntil(w))}
                      </td>
                      <td className="px-4 py-3">
                        <a
                          href={`https://${w.slug}.washcore.ru`}
                          className="font-semibold text-[var(--accent)]"
                        >
                          {w.slug}.washcore.ru
                        </a>
                      </td>
                      <td className="px-4 py-3">
                        {w.slug === "demo" ? (
                          <span className="text-xs text-[var(--ink-soft)]">—</span>
                        ) : (
                          <PlatformMarkPaidForm orgId={w.id} orgName={w.name} />
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Link
                          href={`/platform/${w.id}`}
                          className="font-semibold text-[var(--accent)]"
                        >
                          Открыть
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        {PROTECTED_WASH_SLUGS.has(w.slug) ? (
                          <span className="text-xs text-[var(--ink-soft)]">—</span>
                        ) : (
                          <ArchiveWashForm
                            orgId={w.id}
                            orgName={w.name}
                            compact
                          />
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {PROTECTED_WASH_SLUGS.has(w.slug) ? (
                          <span className="text-xs text-[var(--ink-soft)]">—</span>
                        ) : (
                          <DeleteWashNowForm
                            orgId={w.id}
                            orgName={w.name}
                            compact
                          />
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
