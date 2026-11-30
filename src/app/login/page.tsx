import { redirect } from "next/navigation";
import { getSession, homeForRole } from "@/lib/auth";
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

  const params = await searchParams;
  const staffOnly = params.staff === "1" || params.staff === "true";
  const clientOnly = !staffOnly && (params.as === "client" || !params.as);

  const title = staffOnly
    ? "Вход для сотрудников"
    : clientOnly
      ? "Вход для клиента"
      : "Вход";
  const subtitle = staffOnly
    ? "Владелец, администратор или сотрудник. После входа откроется кабинет вашей мойки."
    : "Телефон и пароль. Запись онлайн и история визитов; мойка — из вашей учётной записи.";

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
          WashCore
        </p>
        <h1 className="brand-mark mt-3 text-3xl text-[var(--ink)] sm:text-4xl">
          {title}
        </h1>
        <p className="mt-3 text-sm text-[var(--ink-soft)] sm:text-base">
          {subtitle}
        </p>

        <div className="mt-6 rounded-xl border border-[var(--line)] bg-white/80 p-5 shadow-[0_8px_24px_rgba(20,33,43,0.05)] sm:p-6">
          <LoginForm
            audience={staffOnly ? "staff" : "client"}
            idPrefix={staffOnly ? "staff-" : "client-"}
            emailPlaceholder="owner@demo.local"
            phonePlaceholder="+7 900 333-44-55"
            emailHint={
              staffOnly
                ? "Кабинет сотрудников. Демо: owner@ / admin@ / staff@demo.local + DEMO_PASSWORD"
                : "Кабинет клиента. Демо: +7 900 333-44-55 + DEMO_PASSWORD"
            }
            submitLabel={staffOnly ? "Войти" : "Войти как клиент"}
          />
        </div>
      </main>
    </div>
  );
}
