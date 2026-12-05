import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession, homeForRole } from "@/lib/auth";
import { BrandMark } from "@/components/ui";
import { StaffForgotPasswordForm } from "@/components/staff-password-forms";

export default async function StaffForgotPasswordPage() {
  const session = await getSession();
  if (session) {
    redirect(homeForRole(session.membership.role));
  }

  return (
    <div className="grain relative flex min-h-screen flex-col overflow-x-hidden">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-5 sm:px-6 sm:py-6">
        <BrandMark className="min-w-0 truncate text-xl text-[var(--ink)]" />
        <Link
          href="/login?staff=1"
          className="text-sm font-semibold text-[var(--accent)]"
        >
          Ко входу
        </Link>
      </header>

      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-4 pb-16 sm:px-6">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">
          WashCore
        </p>
        <h1 className="brand-mark mt-3 text-3xl text-[var(--ink)]">
          Забыли пароль
        </h1>
        <p className="mt-3 text-sm text-[var(--ink-soft)]">
          Укажите email владельца или сотрудника — пришлём ссылку для нового
          пароля.
        </p>
        <div className="mt-6 rounded-xl border border-[var(--line)] bg-white/80 p-5 sm:p-6">
          <StaffForgotPasswordForm />
        </div>
      </main>
    </div>
  );
}
