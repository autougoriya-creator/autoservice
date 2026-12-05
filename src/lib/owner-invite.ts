import { washCabinetUrl, setPasswordUrl } from "@/lib/app-url";
import { createAuthToken } from "@/lib/auth-token";
import {
  buildOwnerInviteEmail,
  sendMail,
  type MailResult,
} from "@/lib/mail";

/** Создаёт INVITE-токен и отправляет письмо владельцу (SMTP или outbox). */
export async function sendOwnerInvite(opts: {
  userId: string;
  ownerName: string;
  ownerEmail: string;
  washName: string;
  washSlug: string;
}): Promise<MailResult & { setPasswordUrl: string; cabinetUrl: string }> {
  const { rawToken } = await createAuthToken(opts.userId, "INVITE");
  const passwordLink = setPasswordUrl(rawToken);
  const cabinetUrl = washCabinetUrl(opts.washSlug);
  const { subject, text } = buildOwnerInviteEmail({
    ownerName: opts.ownerName,
    ownerEmail: opts.ownerEmail,
    washName: opts.washName,
    cabinetUrl,
    setPasswordUrl: passwordLink,
  });

  const result = await sendMail(
    {
      to: opts.ownerEmail,
      subject,
      text,
      previewUrl: passwordLink,
      meta: { washSlug: opts.washSlug, purpose: "INVITE" },
    },
    {
      action: "email.owner_invite.queued",
      entityType: "user",
      entityId: opts.userId,
    },
  );

  return { ...result, setPasswordUrl: passwordLink, cabinetUrl };
}
