import Link from "next/link";
import { PLATFORM_ORG_SLUG } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ButtonLink } from "@/components/ui";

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
            Создание организации и владельца. Клиенты заходят на{" "}
            <span className="font-semibold">{`{slug}.washcore.ru`}</span>.
          </p>
        </div>
        <ButtonLink href="/platform/new">Новая мойка</ButtonLink>
      </div>

      {params.created ? (
        <p
          role="status"
          className="rounded-md border border-[var(--line)] bg-[var(--teal-soft)]/50 px-4 py-3 text-sm text-[var(--ink)]"
        >
          Мойка «{params.created}» создана. Клиентская ссылка:{" "}
          <a
            className="font-semibold text-[var(--accent)]"
            href={`https://${params.created}.washcore.ru`}
          >
            {params.created}.washcore.ru
          </a>
          . Нужны DNS/CF на поддомен (или запись <code>*</code>).
        </p>
      ) : null}

      <div className="overflow-x-auto rounded-lg border border-[var(--line)] bg-white/80">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-[var(--line)] text-xs uppercase tracking-[0.12em] text-[var(--ink-soft)]">
            <tr>
              <th className="px-4 py-3">Название</th>
              <th className="px-4 py-3">Slug</th>
              <th className="px-4 py-3">Участники</th>
              <th className="px-4 py-3">Клиенты</th>
              <th className="px-4 py-3">Ссылка</th>
            </tr>
          </thead>
          <tbody>
            {washes.length === 0 ? (
              <tr>
                <td
                  colSpan={5}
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
              washes.map((w) => (
                <tr
                  key={w.id}
                  className="border-b border-[var(--line)] last:border-0"
                >
                  <td className="px-4 py-3 font-medium text-[var(--ink)]">
                    {w.name}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">{w.slug}</td>
                  <td className="px-4 py-3">{w._count.memberships}</td>
                  <td className="px-4 py-3">{w._count.customers}</td>
                  <td className="px-4 py-3">
                    <a
                      href={`https://${w.slug}.washcore.ru`}
                      className="font-semibold text-[var(--accent)]"
                    >
                      {w.slug}.washcore.ru
                    </a>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
