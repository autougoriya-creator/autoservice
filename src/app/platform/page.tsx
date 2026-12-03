import Link from "next/link";
import { PLATFORM_ORG_SLUG } from "@/lib/auth";
import {
  accessUntil,
  formatRuDate,
  subscriptionLabel,
  subscriptionPhase,
} from "@/lib/billing";
import { prisma } from "@/lib/prisma";
import { ButtonLink } from "@/components/ui";
import { PlatformMarkPaidForm } from "@/components/platform-mark-paid-form";

export default async function PlatformHomePage({
  searchParams,
}: {
  searchParams: Promise<{ created?: string }>;
}) {
  const params = await searchParams;
  const washes = await prisma.organization.findMany({
    where: { slug: { not: PLATFORM_ORG_SLUG } },
    orderBy: { createdAt: "desc" },
    include: {
      _count: { select: { memberships: true, customers: true } },
    },
  });

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">
            Платформа
          </p>
          <h1 className="brand-mark mt-2 text-3xl text-[var(--ink)]">Мойки</h1>
          <p className="mt-2 max-w-xl text-sm text-[var(--ink-soft)]">
            Показал demo → завёл компанию со slug и пробным периодом → клиент
            пробует → отмечаешь оплату (месяц / полгода / год).
          </p>
        </div>
        <ButtonLink href="/platform/new">Новая мойка</ButtonLink>
      </div>

      {params.created ? (
        <p
          role="status"
          className="rounded-md border border-[var(--line)] bg-[var(--teal-soft)]/50 px-4 py-3 text-sm text-[var(--ink)]"
        >
          Мойка «{params.created}» создана. Клиенты:{" "}
          <a
            className="font-semibold text-[var(--accent)]"
            href={`https://${params.created}.washcore.ru`}
          >
            {params.created}.washcore.ru
          </a>
          . Владелец входит на washcore.ru → «Войти».
        </p>
      ) : null}

      <div className="overflow-x-auto rounded-lg border border-[var(--line)] bg-white/80">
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
            </tr>
          </thead>
          <tbody>
            {washes.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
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
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
