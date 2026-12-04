import QRCode from "qrcode";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  buildOtpAuthUri,
  countRecoveryCodes,
  decryptTotpSecret,
  formatTotpSecret,
} from "@/lib/totp";
import {
  PlatformRevokeSessionsForm,
  PlatformTotpSection,
} from "@/components/platform-security-forms";

export default async function PlatformSecurityPage() {
  const session = await requireSession(["PLATFORM_ADMIN"]);

  const user = await prisma.user.findUnique({
    where: { id: session.id },
    select: {
      email: true,
      sessionVersion: true,
      totpEnabledAt: true,
      totpPendingSecretEnc: true,
      totpRecoveryHashes: true,
    },
  });

  if (!user) return null;

  const isEnabled = Boolean(user.totpEnabledAt);
  let qrDataUrl: string | null = null;
  let manualSecret: string | null = null;

  if (!isEnabled && user.totpPendingSecretEnc) {
    try {
      const secret = decryptTotpSecret(user.totpPendingSecretEnc);
      const uri = buildOtpAuthUri({
        issuer: "WashCore Admin",
        email: user.email,
        secret,
      });
      qrDataUrl = await QRCode.toDataURL(uri, {
        width: 200,
        margin: 1,
        errorCorrectionLevel: "M",
      });
      manualSecret = formatTotpSecret(secret);
    } catch (error) {
      console.error("PlatformSecurityPage: failed to render pending TOTP QR", error);
    }
  }

  const recoveryLeft = countRecoveryCodes(user.totpRecoveryHashes);

  return (
    <div className="max-w-2xl space-y-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">
          Платформа
        </p>
        <h1 className="brand-mark mt-2 text-3xl text-[var(--ink)]">
          Безопасность
        </h1>
        <p className="mt-2 text-sm text-[var(--ink-soft)]">
          Двухфакторная защита и управление активными сессиями администратора
          портала ({user.email}).
        </p>
      </div>

      <section className="space-y-4 rounded-xl border border-[var(--line)] bg-white/85 p-5 shadow-[0_6px_20px_rgba(20,33,43,0.04)] sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="brand-mark text-xl text-[var(--ink)]">
            Двухфакторная защита (2FA)
          </h2>
          {isEnabled ? (
            <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-900">
              Включена
              {user.totpEnabledAt
                ? ` с ${user.totpEnabledAt.toLocaleDateString("ru-RU")}`
                : ""}
            </span>
          ) : (
            <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-950">
              Не включена
            </span>
          )}
        </div>

        <PlatformTotpSection
          isEnabled={isEnabled}
          hasPending={Boolean(manualSecret)}
          qrDataUrl={qrDataUrl}
          manualSecret={manualSecret}
          recoveryLeft={recoveryLeft}
        />
      </section>

      <section className="space-y-4 rounded-xl border border-[var(--line)] bg-white/85 p-5 shadow-[0_6px_20px_rgba(20,33,43,0.04)] sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="brand-mark text-xl text-[var(--ink)]">
            Активные сессии
          </h2>
          <span className="text-xs text-[var(--ink-soft)]">
            Версия сессии: #{user.sessionVersion}
          </span>
        </div>
        <PlatformRevokeSessionsForm />
      </section>
    </div>
  );
}
