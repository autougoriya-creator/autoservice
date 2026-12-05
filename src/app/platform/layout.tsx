import { logout } from "@/app/actions/auth";
import { requireSession } from "@/lib/auth";
import { PageFrame } from "@/components/ui";
import { AppShellNav } from "@/components/shell-nav";

export default async function PlatformLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireSession(["PLATFORM_ADMIN"]);

  return (
    <div className="flex min-h-screen flex-col">
      <AppShellNav
        brandHref="/platform"
        title="Кабинет системы"
        orgName="WashCore"
        role="Админ системы"
        links={[
          { href: "/platform", label: "Мойки" },
          { href: "/platform/demos", label: "Демо" },
          { href: "/platform/new", label: "Новая мойка" },
          { href: "/platform/security", label: "Безопасность" },
          { href: "/platform/audit", label: "Журнал" },
        ]}
        logoutAction={logout}
      />
      <PageFrame>{children}</PageFrame>
      <p className="sr-only">
        {session.name} · {session.email}
      </p>
    </div>
  );
}
