import { redirect } from "next/navigation";
import { getPendingTwoFactorUser, getSession, homeForRole } from "@/lib/auth";
import { BrandMark } from "@/components/ui";
import { PlatformTwoFactorForm } from "@/components/platform-two-factor-form";

export default async function PlatformTwoFactorPage() {
  const session = await getSession();
  if (session) {
    redirect(homeForRole(session.membership.role));
  }

  const pending = await getPendingTwoFactorUser();
  if (!pending) {
    redirect("/login?staff=1");
  }

  return (
    <div className="grain relative flex min-h-screen flex-col overflow-x-hidden">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-5 pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-6 sm:py-6">
        <BrandMark className="min-w-0 truncate text-xl text-[var(--ink)]" />
      </header>

      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-4 pb-[max(4rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-16">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">
          Защита кабинета системы
        </p>
        <h1 className="brand-mark mt-3 text-3xl text-[var(--ink)] sm:text-4xl">
          Подтверждение входа
        </h1>
        <p className="mt-3 text-sm text-[var(--ink-soft)] sm:text-base">
          Введите код двухфакторной защиты для входа в кабинет администратора
          портала.
        </p>

        <div className="mt-6 rounded-xl border border-[var(--line)] bg-white/80 p-5 shadow-[0_8px_24px_rgba(20,33,43,0.05)] sm:p-6">
          <PlatformTwoFactorForm email={pending.user.email} />
        </div>
      </main>
    </div>
  );
}
