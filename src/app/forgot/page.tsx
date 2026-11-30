import { redirect } from "next/navigation";
import { getSession, homeForRole } from "@/lib/auth";
import { resolveClientOrganization } from "@/lib/client-org";
import { ClientAuthShell } from "@/components/client-auth-shell";
import { StartPhoneVerifyForm } from "@/components/client-phone-auth-forms";

export default async function ForgotPage({
  searchParams,
}: {
  searchParams: Promise<{ org?: string }>;
}) {
  const session = await getSession();
  if (session) {
    redirect(homeForRole(session.membership.role));
  }

  const params = await searchParams;
  const org = await resolveClientOrganization(params.org ?? null);
  if (!org) {
    redirect("/");
  }

  return (
    <ClientAuthShell
      eyebrow="Кабинет клиента"
      title="Забыли пароль"
      subtitle="Подтвердите телефон тем же способом, что при регистрации, и задайте новый пароль."
    >
      <StartPhoneVerifyForm purpose="RESET" orgSlug={org.slug} />
    </ClientAuthShell>
  );
}
