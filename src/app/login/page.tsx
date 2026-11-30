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
  const staffOnly =
    site.mode === "tenant" &&
    (params.staff === "1" || params.staff === "true");
  const clientOnly =
    site.mode === "tenant" &&
    !staffOnly &&
    (params.as === "client" || !params.as);

  const title = staffOnly
    ? "Вход для сотрудников"
    : clientOnly
      ? "Вход для клиента"
      : "Вход в демо";
  const subtitle = staffOnly
    ? "Кабинет владельца, администратора или сотрудника. Логин и пароль выдаёт администратор."
    : clientOnly
      ? "Личный кабинет: запись онлайн и история визитов."
      : "Доступ закрыт: логин и пароль демо выдаются отдельно. Пароли периодически меняются.";

  const defaultEmail = clientOnly
    ? "client@demo.local"
    : staffOnly
      ? "admin@demo.local"
      : "";

  return (
    <div className="grain relative flex min-h-screen flex-col overflow-x-hidden">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-5 pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-6 sm:py-6">
        <BrandMark className="min-w-0 truncate text-xl text-[var(--ink)]" />
        {site.mode === "tenant" ? (
          staffOnly ? (
            <ButtonLink href="/login?as=client" variant="ghost">
              Клиенту
            </ButtonLink>
          ) : (
            <ButtonLink href="/login?staff=1" variant="ghost">
              Сотрудникам
            </ButtonLink>
          )
        ) : (
          <ButtonLink href="/" variant="ghost">
            На главную
          </ButtonLink>
        )}
      </header>

      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-4 pb-[max(4rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-16">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">
          {site.mode === "demo" ? "demo.washcore.ru" : "Кабинет точки"}
        </p>
        <h1 className="brand-mark mt-3 text-3xl text-[var(--ink)] sm:text-4xl">
          {title}
        </h1>
        <p className="mt-3 text-sm text-[var(--ink-soft)] sm:text-base">
          {subtitle}
        </p>

        <div className="rounded-xl border border-[var(--line)] bg-white/80 p-5 shadow-[0_8px_24px_rgba(20,33,43,0.05)] sm:p-6">
          <LoginForm defaultEmail={defaultEmail} />
        </div>
      </main>
    </div>
  );
}
