import { redirect } from "next/navigation";
import { getSession, homeForRole } from "@/lib/auth";
import { getSiteContext } from "@/lib/site-mode";
import { BrandMark, ButtonLink } from "@/components/ui";
import { LoginForm } from "@/components/login-form";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ staff?: string; as?: string }>;
}) {
  const session = await getSession();
  if (session) {
    redirect(homeForRole(session.membership.role));
  }

  const site = await getSiteContext();
  const params = await searchParams;

  // На витрине нет кабинета — отправляем на тестовый тенант
  if (site.mode === "marketing") {
    redirect("https://demo.washcore.ru/login");
  }

  const staffOnly = params.staff === "1" || params.staff === "true";
  const clientOnly = !staffOnly && (params.as === "client" || !params.as);
  const isDemoTenant = site.tenantSlug === "demo";

  const title = staffOnly
    ? "Вход для сотрудников"
    : clientOnly
      ? "Вход для клиента"
      : "Вход";
  const subtitle = staffOnly
    ? "Кабинет владельца, администратора или сотрудника этой точки."
    : clientOnly
      ? "Личный кабинет: запись онлайн и история визитов."
      : "Введите логин и пароль, выданные администратором.";

  const defaultEmail =
    isDemoTenant && clientOnly
      ? "client@demo.local"
      : isDemoTenant && staffOnly
        ? "admin@demo.local"
        : "";

  return (
    <div className="grain relative flex min-h-screen flex-col overflow-x-hidden">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-5 pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-6 sm:py-6">
        <BrandMark className="min-w-0 truncate text-xl text-[var(--ink)]" />
        {staffOnly ? (
          <ButtonLink href="/login?as=client" variant="ghost">
            Клиенту
          </ButtonLink>
        ) : (
          <ButtonLink href="/login?staff=1" variant="ghost">
            Сотрудникам
          </ButtonLink>
        )}
      </header>

      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-4 pb-[max(4rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-16">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">
          {isDemoTenant ? "demo.washcore.ru · тестовый контур" : "Кабинет точки"}
        </p>
        <h1 className="brand-mark mt-3 text-3xl text-[var(--ink)] sm:text-4xl">
          {title}
        </h1>
        <p className="mt-3 text-sm text-[var(--ink-soft)] sm:text-base">
          {subtitle}
        </p>

        <div className="mt-6 rounded-xl border border-[var(--line)] bg-white/80 p-5 shadow-[0_8px_24px_rgba(20,33,43,0.05)] sm:p-6">
          <LoginForm defaultEmail={defaultEmail} />
        </div>
      </main>
    </div>
  );
}
