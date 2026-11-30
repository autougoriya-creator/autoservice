import { getSession, homeForRole } from "@/lib/auth";
import { getSiteContext } from "@/lib/site-mode";
import { BrandMark, ButtonLink } from "@/components/ui";

export default async function LandingPage() {
  const session = await getSession();
  const site = await getSiteContext();

  if (site.mode === "tenant") {
    return <TenantLanding sessionHome={session ? homeForRole(session.membership.role) : null} />;
  }

  return <DemoLanding sessionHome={session ? homeForRole(session.membership.role) : null} />;
}

function DemoLanding({ sessionHome }: { sessionHome: string | null }) {
  return (
    <div className="grain relative flex min-h-screen flex-col overflow-x-hidden">
      <div
        aria-hidden
        className="animate-wash pointer-events-none absolute inset-y-0 right-0 w-[58%] bg-[linear-gradient(115deg,transparent_0%,rgba(20,33,43,0.88)_28%,rgba(20,33,43,0.96)_100%)] max-lg:hidden"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-y-0 right-0 hidden w-[58%] bg-[url('data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22800%22 height=%22800%22 viewBox=%220 0 800 800%22%3E%3Cdefs%3E%3ClinearGradient id=%22g%22 x1=%220%22 y1=%220%22 x2=%221%22 y2=%221%22%3E%3Cstop stop-color=%22%23c45c26%22 stop-opacity=%220.35%22/%3E%3Cstop offset=%221%22 stop-color=%22%231a6b5c%22 stop-opacity=%220.2%22/%3E%3C/linearGradient%3E%3C/defs%3E%3Cpath fill=%22url(%23g)%22 d=%22M0 520c80-40 160-120 260-140s220 40 320 20 180-120 220-180v580H0z%22/%3E%3Cpath fill=%22none%22 stroke=%22rgba(255,255,255,0.08)%22 stroke-width=%222%22 d=%22M40 640c120-80 240-90 360-60s240 40 360-20%22/%3E%3Ccircle cx=%22620%22 cy=%22220%22 r=%2280%22 fill=%22none%22 stroke=%22rgba(255,255,255,0.1)%22 stroke-width=%2212%22/%3E%3Ccircle cx=%22620%22 cy=%22220%22 r=%2236%22 fill=%22rgba(196,92,38,0.35)%22/%3E%3C/svg%3E')] bg-cover bg-center opacity-90 max-lg:hidden"
      />

      <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-5 pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-6 sm:py-6">
        <BrandMark className="min-w-0 truncate text-xl text-[var(--ink)] sm:text-2xl" />
        <nav className="flex shrink-0 items-center gap-3">
          {sessionHome ? (
            <ButtonLink href={sessionHome} variant="dark">
              В кабинет
            </ButtonLink>
          ) : (
            <ButtonLink href="/login" variant="ghost">
              Демо-вход
            </ButtonLink>
          )}
        </nav>
      </header>

      <section className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-4 pb-[max(5rem,env(safe-area-inset-bottom))] pt-6 sm:px-6 sm:pb-20 sm:pt-8 lg:pb-28">
        <div className="max-w-xl">
          <p className="animate-rise text-xs font-semibold uppercase tracking-[0.22em] text-[var(--accent)]">
            Демо · demo.washcore.ru
          </p>
          <h1 className="animate-rise-delay brand-mark mt-4 text-4xl leading-[1.05] text-[var(--ink)] sm:text-6xl lg:text-7xl">
            Autoservice
          </h1>
          <p className="animate-rise-delay-2 mt-5 max-w-md text-base leading-relaxed text-[var(--ink-soft)] sm:text-lg">
            Готовая точка «Автомойка Север»: четыре кабинета — владелец,
            администратор, сотрудник и клиент. Вход по логину и паролю.
          </p>
          <div className="animate-rise-delay-2 mt-8 flex flex-wrap gap-3">
            {sessionHome ? (
              <ButtonLink href={sessionHome}>Продолжить</ButtonLink>
            ) : (
              <ButtonLink href="/login">Войти в демо</ButtonLink>
            )}
          </div>
        </div>

        <div className="mt-12 grid gap-8 border-t border-[var(--line)] pt-8 sm:mt-16 sm:pt-10 lg:hidden">
          <HeroVisualMobile />
        </div>
      </section>

      <aside className="absolute bottom-10 right-10 z-10 hidden max-w-sm text-right text-white/80 lg:block">
        <p className="animate-pulse-soft text-xs uppercase tracking-[0.2em] text-[var(--accent)]">
          Демо-тенант
        </p>
        <p className="mt-2 font-medium text-white">Автомойка Север</p>
        <p className="mt-1 text-sm text-white/65">
          Владелец · администратор · сотрудник · клиент
        </p>
      </aside>
    </div>
  );
}

function TenantLanding({ sessionHome }: { sessionHome: string | null }) {
  return (
    <div className="grain relative flex min-h-screen flex-col overflow-x-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(196,92,38,0.12),transparent_55%),linear-gradient(180deg,var(--paper)_0%,var(--paper-deep)_100%)]"
      />

      <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-5 pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-6 sm:py-6">
        <BrandMark className="min-w-0 truncate text-xl text-[var(--ink)] sm:text-2xl" />
        <nav className="flex shrink-0 items-center gap-3">
          {sessionHome ? (
            <ButtonLink href={sessionHome} variant="dark">
              В кабинет
            </ButtonLink>
          ) : (
            <ButtonLink href="/login?staff=1" variant="ghost">
              Войти
            </ButtonLink>
          )}
        </nav>
      </header>

      <section className="relative z-10 mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-4 pb-[max(5rem,env(safe-area-inset-bottom))] pt-6 sm:px-6 sm:pb-20 sm:pt-8">
        <p className="animate-rise text-center text-xs font-semibold uppercase tracking-[0.22em] text-[var(--accent)]">
          Онлайн-запись
        </p>
        <h1 className="animate-rise-delay brand-mark mt-4 text-center text-3xl leading-[1.05] text-[var(--ink)] sm:text-5xl">
          Autoservice
        </h1>
        <p className="animate-rise-delay-2 mx-auto mt-4 max-w-md text-center text-base leading-relaxed text-[var(--ink-soft)]">
          Запишитесь на мойку в личном кабинете или войдите, если вы уже клиент
          этой точки.
        </p>
        <div className="animate-rise-delay-2 mt-8 flex flex-col items-stretch gap-3 sm:mx-auto sm:w-full sm:max-w-xs">
          {sessionHome ? (
            <ButtonLink href={sessionHome} className="justify-center">
              В кабинет
            </ButtonLink>
          ) : (
            <ButtonLink href="/login?as=client" className="justify-center">
              Войти как клиент
            </ButtonLink>
          )}
        </div>
      </section>
    </div>
  );
}

function HeroVisualMobile() {
  return (
    <div className="overflow-hidden rounded-2xl bg-[var(--ink)] p-6 text-white shadow-[var(--shadow)]">
      <p className="text-xs uppercase tracking-[0.2em] text-[var(--accent)]">
        Операции точки
      </p>
      <p className="brand-mark mt-3 text-2xl">Посты · запись · ЛК</p>
      <p className="mt-3 text-sm text-white/70">
        Демо-вход по четырём ролям: логин и пароль выдаются отдельно.
      </p>
    </div>
  );
}
