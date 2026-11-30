import { getSession, homeForRole } from "@/lib/auth";
import { getSiteContext } from "@/lib/site-mode";
import { BrandMark, ButtonLink } from "@/components/ui";
import { LoginForm } from "@/components/login-form";

export default async function LandingPage() {
  const session = await getSession();
  const site = await getSiteContext();
  const sessionHome = session ? homeForRole(session.membership.role) : null;

  return <PortalLanding sessionHome={sessionHome} tenantSlug={site.tenantSlug} />;
}

/**
 * Единая точка входа washcore.ru:
 * сверху — вход сотрудников; по центру — сразу форма клиента (без лишнего клика).
 */
function PortalLanding({
  sessionHome,
  tenantSlug,
}: {
  sessionHome: string | null;
  tenantSlug: string | null;
}) {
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

      <section className="relative z-10 mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 pb-[max(5rem,env(safe-area-inset-bottom))] pt-6 sm:px-6 sm:pb-20 sm:pt-8">
        <p className="animate-rise text-center text-xs font-semibold uppercase tracking-[0.22em] text-[var(--accent)]">
          {tenantSlug ? `Точка · ${tenantSlug}` : "Кабинет клиента"}
        </p>
        <h1 className="animate-rise-delay brand-mark mt-4 text-center text-4xl leading-[1.05] text-[var(--ink)] sm:text-5xl">
          Autoservice
        </h1>
        <p className="animate-rise-delay-2 mx-auto mt-4 max-w-md text-center text-base leading-relaxed text-[var(--ink-soft)]">
          Войдите, чтобы записаться и смотреть историю. Мойка подтянется из
          вашей учётной записи.
        </p>

        <div className="animate-rise-delay-2 mt-8">
          {sessionHome ? (
            <div className="flex justify-center">
              <ButtonLink href={sessionHome} className="justify-center">
                В кабинет
              </ButtonLink>
            </div>
          ) : (
            <div className="rounded-xl border border-[var(--line)] bg-white/80 p-5 shadow-[0_8px_24px_rgba(20,33,43,0.05)] sm:p-6">
              <LoginForm
                idPrefix="client-"
                emailPlaceholder="client@demo.local"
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
