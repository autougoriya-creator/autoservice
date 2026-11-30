import { getSession, homeForRole } from "@/lib/auth";
import { logout } from "@/app/actions/auth";
import { BrandMark, ButtonLink, SubmitButton } from "@/components/ui";
import { LoginForm } from "@/components/login-form";

export default async function LandingPage() {
  const session = await getSession();
  const sessionHome = session ? homeForRole(session.membership.role) : null;

  return (
    <PortalLanding
      sessionHome={sessionHome}
      sessionLabel={
        session
          ? `${session.name} · ${session.membership.role === "CLIENT" ? "клиент" : "сотрудник"}`
          : null
      }
    />
  );
}

/**
 * Единая точка входа washcore.ru:
 * бренд WashCore как hero; сверху — вход сотрудников; по центру — форма клиента.
 */
function PortalLanding({
  sessionHome,
  sessionLabel,
}: {
  sessionHome: string | null;
  sessionLabel: string | null;
}) {
  return (
    <div className="portal-shell grain relative flex min-h-dvh flex-col overflow-x-hidden">
      <div aria-hidden className="portal-atmosphere pointer-events-none absolute inset-0" />
      <div aria-hidden className="portal-bay-lines pointer-events-none absolute inset-0" />
      <div
        aria-hidden
        className="animate-wash pointer-events-none absolute inset-y-[12%] left-[-8%] hidden w-[55%] bg-[linear-gradient(105deg,transparent_0%,rgba(13,148,136,0.14)_42%,rgba(20,33,43,0.55)_100%)] sm:block"
      />

      <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-5 pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-6 sm:py-6">
        <BrandMark className="min-w-0 truncate text-lg text-[var(--ink)] sm:text-xl" />
        <nav className="flex shrink-0 items-center gap-3">
          {sessionHome ? (
            <>
              <ButtonLink href={sessionHome} variant="dark">
                В кабинет
              </ButtonLink>
              <form action={logout}>
                <SubmitButton variant="ghost" className="!w-auto px-4 py-2.5">
                  Выйти
                </SubmitButton>
              </form>
            </>
          ) : (
            <ButtonLink href="/login?staff=1" variant="ghost">
              Войти
            </ButtonLink>
          )}
        </nav>
      </header>

      <section className="relative z-10 mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 pb-[max(4.5rem,env(safe-area-inset-bottom))] pt-4 sm:px-6 sm:pb-16">
        <p className="animate-rise text-center text-[0.7rem] font-semibold uppercase tracking-[0.28em] text-[var(--accent)]">
          Диспетчерская мойки
        </p>
        <h1 className="animate-rise-delay brand-mark mt-3 text-center text-[clamp(2.75rem,12vw,4.75rem)] leading-[0.92] text-[var(--ink)]">
          Wash<span className="text-[var(--accent)]">Core</span>
        </h1>
        <p className="animate-rise-delay-2 mx-auto mt-5 max-w-sm text-center text-base leading-relaxed text-[var(--ink-soft)] sm:text-[1.05rem]">
          Войдите по номеру телефона, чтобы записаться и смотреть историю.
          Мойка подтянется из вашей учётной записи.
        </p>

        <div className="animate-rise-delay-2 mt-9">
          {sessionHome ? (
            <div className="flex flex-col items-center gap-3 text-center">
              {sessionLabel ? (
                <p className="text-sm text-[var(--ink-soft)]">
                  Сейчас: {sessionLabel}
                </p>
              ) : null}
              <ButtonLink href={sessionHome} className="justify-center">
                В кабинет
              </ButtonLink>
              <form action={logout} className="w-full max-w-xs">
                <SubmitButton variant="ghost">
                  Выйти и войти как клиент
                </SubmitButton>
              </form>
            </div>
          ) : (
            <div className="portal-login-panel rounded-lg border border-[var(--line)] bg-[rgba(255,255,255,0.72)] p-5 backdrop-blur-md sm:p-6">
              <LoginForm
                idPrefix="client-"
                audience="client"
                phonePlaceholder="+7 900 333-44-55"
                emailHint="Клиент входит по телефону. Демо: +7 900 333-44-55 + DEMO_PASSWORD. Сотрудники — «Войти» сверху."
                submitLabel="Войти как клиент"
                className="space-y-4"
              />
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
