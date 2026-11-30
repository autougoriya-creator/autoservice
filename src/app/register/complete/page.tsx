import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { getSession, homeForRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ClientAuthShell } from "@/components/client-auth-shell";
import { CompleteRegistrationForm } from "@/components/client-phone-auth-forms";

export default async function RegisterCompletePage() {
  const session = await getSession();
  if (session) {
    redirect(homeForRole(session.membership.role));
  }

  const jar = await cookies();
  const grantId = jar.get("washcore_phone_grant")?.value;
  if (!grantId) {
    redirect("/register");
  }
  const grant = await prisma.phoneVerifiedGrant.findUnique({
    where: { id: grantId },
  });
  if (
    !grant ||
    grant.purpose !== "REGISTER" ||
    grant.consumedAt ||
    grant.expiresAt < new Date()
  ) {
    redirect("/register");
  }

  return (
    <ClientAuthShell
      eyebrow="Кабинет клиента"
      title="Имя и пароль"
      subtitle="Номер подтверждён. Придумайте пароль для входа в следующий раз — SMS при каждом визите не нужна."
    >
      <CompleteRegistrationForm />
    </ClientAuthShell>
  );
}
