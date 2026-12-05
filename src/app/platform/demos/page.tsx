import { prisma } from "@/lib/prisma";
import { formatRuPhoneDisplay } from "@/lib/phone-ru";

function formatRuDateTime(d: Date): string {
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Asia/Yekaterinburg",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export default async function PlatformDemoRequestsPage() {
  const requests = await prisma.demoRequest.findMany({
    orderBy: { createdAt: "desc" },
    take: 200,
  });

  return (
    <div className="space-y-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">
          Платформа
        </p>
        <h1 className="brand-mark mt-2 text-3xl text-[var(--ink)]">
          Заявки на демо
        </h1>
        <p className="mt-2 text-sm text-[var(--ink-soft)]">
          С главной washcore.ru · последние {requests.length}
        </p>
      </div>

      <div className="overflow-x-auto rounded-lg border border-[var(--line)] bg-white/80">
        {requests.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-[var(--ink-soft)]">
            Пока нет заявок.
          </p>
        ) : (
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-[var(--line)] bg-white/60 text-xs uppercase tracking-[0.08em] text-[var(--ink-soft)]">
              <tr>
                <th className="px-4 py-3 font-semibold">Когда</th>
                <th className="px-4 py-3 font-semibold">Имя</th>
                <th className="px-4 py-3 font-semibold">Телефон</th>
                <th className="px-4 py-3 font-semibold">Email</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((r) => (
                <tr
                  key={r.id}
                  className="border-b border-[var(--line)] last:border-0"
                >
                  <td className="whitespace-nowrap px-4 py-3 text-[var(--ink-soft)]">
                    {formatRuDateTime(r.createdAt)}
                  </td>
                  <td className="px-4 py-3 font-medium text-[var(--ink)]">
                    {r.name}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-[var(--ink)]">
                    <a
                      href={`tel:${r.phone}`}
                      className="font-semibold text-[var(--accent)] hover:underline"
                    >
                      {formatRuPhoneDisplay(r.phone)}
                    </a>
                  </td>
                  <td className="px-4 py-3 text-[var(--ink)]">
                    <a
                      href={`mailto:${r.email}`}
                      className="hover:underline"
                    >
                      {r.email}
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
