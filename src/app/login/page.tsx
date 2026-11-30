import { redirect } from "next/navigation";
import { loginAs } from "@/app/actions/auth";
import {
  DEMO_LOGIN_ACCOUNTS,
  getSession,
  homeForRole,
} from "@/lib/auth";
import { getSiteContext } from "@/lib/site-mode";
import { BrandMark, ButtonLink, SubmitButton } from "@/components/ui";
import { prisma } from "@/lib/prisma";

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

  const accounts = DEMO_LOGIN_ACCOUNTS.filter((account) => {
    if (staffOnly) {
      return account.email !== "client@demo.local";
    }
    if (clientOnly) {
      return account.email === "client@demo.local";
    }
    return true;
  });

  const users = await prisma.user.findMany({
    where: {
      email: { in: DEMO_LOGIN_ACCOUNTS.map((a) => a.email) },
    },
    include: {
      memberships: {
        include: { organization: true },
        take: 1,
      },
    },
  });

  const byEmail = Object.fromEntries(users.map((u) => [u.email, u]));

  const title = staffOnly
    ? "Вход для сотрудников"
    : clientOnly
      ? "Вход для клиента"
      : "Демо-вход";
  const subtitle = staffOnly
    ? "Кабинет владельца, администратора или сотрудника этой точки."
    : clientOnly
      ? "Личный кабинет: запись онлайн и история визитов. Пароль пока не нужен — демо-режим."
      : "Только демо: выберите одну из четырёх ролей. Пароль не нужен, cookie сохранится на 14 дней.";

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
        <h1 className="brand-mark mt-3 text-3xl text-[var(--ink)] sm:text-4xl">{title}</h1>
        <p className="mt-3 text-sm text-[var(--ink-soft)] sm:text-base">{subtitle}</p>

        {users.length === 0 ? (
          <div className="mt-8 rounded-xl border border-dashed border-[var(--line)] bg-white/70 p-6 text-sm text-[var(--ink-soft)]">
            Демо-пользователи не найдены. В корне проекта выполните{" "}
            <code className="rounded bg-[var(--paper-deep)] px-1.5 py-0.5 text-[var(--ink)]">
              npm run db:seed
            </code>
            .
          </div>
        ) : (
          <ul className="mt-8 space-y-3">
            {accounts.map((account) => {
              const user = byEmail[account.email];
              if (!user) return null;
              const org = user.memberships[0]?.organization;

              return (
                <li
                  key={account.email}
                  className="rounded-xl border border-[var(--line)] bg-white/80 p-4 shadow-[0_8px_24px_rgba(20,33,43,0.05)]"
                >
                  <form
                    action={async () => {
                      "use server";
                      await loginAs(account.email);
                    }}
                  >
                    <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <p className="font-semibold text-[var(--ink)]">
                          {account.label}
                        </p>
                        <p className="mt-1 break-words text-sm text-[var(--ink-soft)]">
                          {user.name}
                          {org ? ` · ${org.name}` : ""}
                        </p>
                        <p className="mt-1 break-all text-xs text-[var(--ink-soft)]">
                          {account.email}
                        </p>
                      </div>
                      <span className="w-fit shrink-0 rounded-md bg-[var(--teal-soft)] px-2 py-1 text-xs font-semibold text-[var(--teal)]">
                        {account.description}
                      </span>
                    </div>
                    <SubmitButton>
                      Войти как {account.label.toLowerCase()}
                    </SubmitButton>
                  </form>
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </div>
  );
}
