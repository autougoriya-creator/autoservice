import { redirect } from "next/navigation";
import { getSession, homeForRole } from "@/lib/auth";
import { resolveClientOrganization } from "@/lib/client-org";
import { ClientAuthShell } from "@/components/client-auth-shell";
import { StartPhoneVerifyForm } from "@/components/client-phone-auth-forms";

export default async function RegisterPage({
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
      title="Регистрация"
      subtitle="Подтвердите телефон звонком (или SMS), затем задайте имя и пароль. Если мойка уже знает ваш номер — карточка оживится."
    >
      <StartPhoneVerifyForm purpose="REGISTER" orgSlug={org.slug} />
    </ClientAuthShell>
  );
}
