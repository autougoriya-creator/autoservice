import { getSession, homeForRole } from "@/lib/auth";
import { logout } from "@/app/actions/auth";
import { getSiteContext } from "@/lib/site-mode";
import { prisma } from "@/lib/prisma";
import { BrandMark, ButtonLink, SubmitButton } from "@/components/ui";
import { LoginForm } from "@/components/login-form";

export default async function LandingPage() {
  const session = await getSession();
  const sessionHome = session ? homeForRole(session.membership.role) : null;
  const site = await getSiteContext();

  if (site.mode === "tenant" && site.tenantSlug) {
    const org = await prisma.organization.findUnique({
      where: { slug: site.tenantSlug },
    });
    if (!org) {
      return <UnknownWash slug={site.tenantSlug} />;
    }
    return (
      <TenantLanding
        orgName={org.name}
        orgSlug={org.slug}
        sessionHome={sessionHome}
        sessionIsClient={session?.membership.role === "CLIENT"}
      />
    );
  }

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

/** washcore.ru — приветствие сервиса + вход сотрудников. */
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

      <section className="relative z-10 mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-4 pb-[max(4.5rem,env(safe-area-inset-bottom))] pt-4 sm:px-6 sm:pb-16">
        <p className="animate-rise text-center text-[0.7rem] font-semibold uppercase tracking-[0.28em] text-[var(--accent)]">
          Диспетчерская мойки
        </p>
        <h1 className="animate-rise-delay brand-mark mt-3 text-center text-[clamp(2.75rem,12vw,4.75rem)] leading-[0.92] text-[var(--ink)]">
          Wash<span className="text-[var(--accent)]">Core</span>
        </h1>
        <p className="animate-rise-delay-2 mx-auto mt-5 max-w-md text-center text-base leading-relaxed text-[var(--ink-soft)] sm:text-[1.05rem]">
          Сервис для автомоек: стол смены, запись и кабинет клиента. Сотрудники
          входят сверху. Клиенты — по ссылке своей мойки.
        </p>

        <div className="animate-rise-delay-2 mt-10 flex flex-col items-center gap-4">
          {sessionHome ? (
            <>
              {sessionLabel ? (
                <p className="text-sm text-[var(--ink-soft)]">
                  Сейчас: {sessionLabel}
                </p>
              ) : null}
              <ButtonLink href={sessionHome} className="justify-center">
                В кабинет
              </ButtonLink>
            </>
          ) : (
            <ButtonLink href="/login?staff=1" className="justify-center px-8">
              Войти как сотрудник
            </ButtonLink>
          )}
          <p className="max-w-sm text-center text-sm text-[var(--ink-soft)]">
            Клиентам демо-мойки:{" "}
            <a
              href="https://demo.washcore.ru"
              className="font-semibold text-[var(--accent)] hover:text-[var(--accent-deep)]"
            >
              demo.washcore.ru
            </a>
          </p>
        </div>
      </section>
    </div>
  );
}

/** {slug}.washcore.ru — вход клиентов этой мойки. */
function TenantLanding({
  orgName,
  orgSlug,
  sessionHome,
  sessionIsClient,
}: {
  orgName: string;
  orgSlug: string;
  sessionHome: string | null;
  sessionIsClient: boolean;
}) {
  return (
    <div className="portal-shell grain relative flex min-h-dvh flex-col overflow-x-hidden">
      <div aria-hidden className="portal-atmosphere pointer-events-none absolute inset-0" />
      <div aria-hidden className="portal-bay-lines pointer-events-none absolute inset-0" />

      <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-5 pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-6 sm:py-6">
        <div className="min-w-0">
          <BrandMark className="truncate text-lg text-[var(--ink)] sm:text-xl" />
          <p className="mt-0.5 truncate text-xs font-semibold uppercase tracking-[0.14em] text-[var(--ink-soft)]">
            {orgName}
          </p>
        </div>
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
            <ButtonLink href="https://washcore.ru/login?staff=1" variant="ghost">
              Сотрудникам
            </ButtonLink>
          )}
        </nav>
      </header>

      <section className="relative z-10 mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 pb-[max(4.5rem,env(safe-area-inset-bottom))] pt-4 sm:px-6 sm:pb-16">
        <p className="animate-rise text-center text-[0.7rem] font-semibold uppercase tracking-[0.28em] text-[var(--accent)]">
          Личный кабинет
        </p>
        <h1 className="animate-rise-delay brand-mark mt-3 text-center text-[clamp(2rem,8vw,3rem)] leading-[0.95] text-[var(--ink)]">
          {orgName}
        </h1>
        <p className="animate-rise-delay-2 mx-auto mt-4 max-w-sm text-center text-base leading-relaxed text-[var(--ink-soft)]">
          Войдите по телефону, чтобы записаться и смотреть историю визитов.
        </p>

        <div className="animate-rise-delay-2 mt-9">
          {sessionHome && sessionIsClient ? (
            <div className="flex justify-center">
              <ButtonLink href={sessionHome} className="justify-center">
                В кабинет
              </ButtonLink>
            </div>
          ) : sessionHome && !sessionIsClient ? (
            <div className="flex flex-col items-center gap-3 text-center">
              <p className="text-sm text-[var(--ink-soft)]">
                Вы вошли как сотрудник. Клиентский кабинет — после выхода.
              </p>
              <ButtonLink href={sessionHome} className="justify-center">
                В рабочий кабинет
              </ButtonLink>
              <form action={logout} className="w-full max-w-xs">
                <SubmitButton variant="ghost">Выйти</SubmitButton>
              </form>
            </div>
          ) : (
            <div className="portal-login-panel rounded-lg border border-[var(--line)] bg-[rgba(255,255,255,0.72)] p-5 backdrop-blur-md sm:p-6">
              <LoginForm
                idPrefix="client-"
                audience="client"
                orgSlug={orgSlug}
                phonePlaceholder="+7 900 333-44-55"
                emailHint={
                  orgSlug === "demo"
                    ? "Демо: +7 900 333-44-55 + DEMO_PASSWORD"
                    : "Номер, который знает эта мойка, или зарегистрируйтесь."
                }
                submitLabel="Войти"
                className="space-y-4"
              />
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function UnknownWash({ slug }: { slug: string }) {
  return (
    <div className="grain flex min-h-dvh flex-col items-center justify-center px-4 text-center">
      <BrandMark className="text-2xl" href="https://washcore.ru" />
      <h1 className="brand-mark mt-8 text-3xl text-[var(--ink)]">Мойка не найдена</h1>
      <p className="mt-3 max-w-sm text-[var(--ink-soft)]">
        Поддомен «{slug}» не привязан к организации. Проверьте ссылку или откройте{" "}
        <a href="https://washcore.ru" className="font-semibold text-[var(--accent)]">
          washcore.ru
        </a>
        .
      </p>
    </div>
  );
}
