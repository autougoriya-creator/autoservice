import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { getSession, homeForRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ClientAuthShell } from "@/components/client-auth-shell";
import { CompletePasswordResetForm } from "@/components/client-phone-auth-forms";

export default async function ForgotNewPasswordPage() {
  const session = await getSession();
  if (session) {
    redirect(homeForRole(session.membership.role));
  }

  const jar = await cookies();
  const grantId = jar.get("washcore_phone_grant")?.value;
  if (!grantId) {
    redirect("/forgot");
  }
  const grant = await prisma.phoneVerifiedGrant.findUnique({
    where: { id: grantId },
  });
  if (
    !grant ||
    grant.purpose !== "RESET" ||
    grant.consumedAt ||
    grant.expiresAt < new Date()
  ) {
    redirect("/forgot");
  }

  return (
    <ClientAuthShell
      eyebrow="Кабинет клиента"
      title="Новый пароль"
      subtitle="Номер подтверждён. Задайте новый пароль и войдите в кабинет."
    >
      <CompletePasswordResetForm />
    </ClientAuthShell>
  );
}
