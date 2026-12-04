import Link from "next/link";
import { AUDIT_ACTION_LABEL } from "@/lib/audit";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const FILTERS = [
  { key: "all", label: "Все события", prefix: null },
  { key: "auth", label: "Вход и 2FA", prefix: "auth." },
  { key: "platform", label: "Платформа", prefix: "platform." },
  { key: "phone", label: "Телефон / SMS", prefix: "phone_verify." },
  { key: "ops", label: "Мойки и справочники", prefix: "ops" },
] as const;

type FilterKey = (typeof FILTERS)[number]["key"];

function formatDateTime(date: Date): string {
  return date.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function summarizeMeta(metaJson: string | null): string {
  if (!metaJson) return "—";
  try {
    const parsed = JSON.parse(metaJson) as Record<string, unknown>;
    const parts = Object.entries(parsed)
      .filter(([, v]) => v !== null && v !== undefined && v !== "")
      .slice(0, 4)
      .map(([k, v]) => `${k}: ${String(v)}`);
    return parts.length > 0 ? parts.join(" · ") : "—";
  } catch {
    return metaJson.slice(0, 120);
  }
}

export default async function PlatformAuditPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  await requireSession(["PLATFORM_ADMIN"]);
  const params = await searchParams;
  const activeFilter: FilterKey = FILTERS.some((f) => f.key === params.filter)
    ? (params.filter as FilterKey)
    : "all";

  const where =
    activeFilter === "all"
      ? {}
      : activeFilter === "ops"
        ? {
            NOT: [
              { action: { startsWith: "auth." } },
              { action: { startsWith: "platform." } },
              { action: { startsWith: "phone_verify." } },
            ],
          }
        : {
            action: {
              startsWith:
                FILTERS.find((f) => f.key === activeFilter)?.prefix ?? "",
            },
          };

  const rows = await prisma.auditLog.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">
          Платформа
        </p>
        <h1 className="brand-mark mt-2 text-3xl text-[var(--ink)]">
          Журнал безопасности
        </h1>
        <p className="mt-2 text-sm text-[var(--ink-soft)]">
          Последние 100 критичных действий: входы, 2FA, пароли, операции с
          мойками, закрытие заказов и удаление записей.
        </p>
      </div>

      <nav className="flex flex-wrap gap-2" aria-label="Фильтр журнала">
        {FILTERS.map((f) => {
          const active = f.key === activeFilter;
          return (
            <Link
              key={f.key}
              href={
                f.key === "all"
                  ? "/platform/audit"
                  : `/platform/audit?filter=${f.key}`
              }
              className={`rounded-md px-3 py-1.5 text-sm font-semibold ${
                active
                  ? "bg-[var(--ink)] text-white"
                  : "border border-[var(--line)] bg-white/70 text-[var(--ink)] hover:bg-white"
              }`}
            >
              {f.label}
            </Link>
          );
        })}
      </nav>

      {rows.length === 0 ? (
        <p className="rounded-xl border border-[var(--line)] bg-white/80 p-6 text-sm text-[var(--ink-soft)]">
          Записей по этому фильтру пока нет.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[var(--line)] bg-white/85 shadow-[0_6px_20px_rgba(20,33,43,0.04)]">
          <table className="w-full min-w-[720px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--line)] bg-[var(--paper-soft)]/70 text-xs uppercase tracking-[0.08em] text-[var(--ink-soft)]">
                <th className="px-4 py-3 font-semibold">Время</th>
                <th className="px-4 py-3 font-semibold">Событие</th>
                <th className="px-4 py-3 font-semibold">Кто</th>
                <th className="px-4 py-3 font-semibold">IP</th>
                <th className="px-4 py-3 font-semibold">Подробности</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {rows.map((row) => {
                const isAlert =
                  row.action.includes("failed") ||
                  row.action.includes("blocked") ||
                  row.action.includes("deleted");
                return (
                  <tr key={row.id} className="align-top hover:bg-white">
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-[var(--ink-soft)]">
                      {formatDateTime(row.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`font-semibold ${
                          isAlert ? "text-red-800" : "text-[var(--ink)]"
                        }`}
                      >
                        {AUDIT_ACTION_LABEL[row.action] ?? row.action}
                      </span>
                      <div className="font-mono text-[11px] text-[var(--ink-soft)]">
                        {row.action}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-medium text-[var(--ink)]">
                        {row.actorEmail ?? "—"}
                      </div>
                      {row.actorRole ? (
                        <div className="text-[11px] text-[var(--ink-soft)]">
                          {row.actorRole}
                        </div>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-[var(--ink-soft)]">
                      {row.ip ?? "—"}
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--ink-soft)]">
                      {summarizeMeta(row.metaJson)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
