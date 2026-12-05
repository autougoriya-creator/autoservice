/**
 * Базовый домен кабинетов и портал из env (без хардкода секретов).
 * APP_URL — портал (ссылки invite/reset), BASE_DOMAIN — {slug}.domain.
 */

function stripTrailingSlash(url: string) {
  return url.replace(/\/+$/, "");
}

export function baseDomain(): string {
  const fromEnv = (process.env.BASE_DOMAIN ?? "").trim().toLowerCase();
  if (fromEnv) return fromEnv.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  const app = (process.env.APP_URL ?? "").trim();
  if (app) {
    try {
      return new URL(app).hostname.replace(/^www\./, "");
    } catch {
      /* fallthrough */
    }
  }
  return "washcore.ru";
}

/** Портал для ссылок set-password / forgot (не поддомен мойки). */
export function portalOrigin(): string {
  const app = (process.env.APP_URL ?? "").trim();
  if (app) return stripTrailingSlash(app);
  return `https://${baseDomain()}`;
}

/** URL кабинета мойки: https://{slug}.{BASE_DOMAIN} */
export function washCabinetUrl(slug: string): string {
  return `https://${slug}.${baseDomain()}`;
}

export function setPasswordUrl(rawToken: string): string {
  return `${portalOrigin()}/set-password?token=${encodeURIComponent(rawToken)}`;
}

export function staffForgotPasswordUrl(): string {
  return `${portalOrigin()}/forgot-password`;
}
