import { headers } from "next/headers";

/**
 * portal — единая точка входа washcore.ru (и localhost).
 * tenant — опциональный ярлык {slug}.washcore.ru (не для логина).
 *
 * Демо-мойка = Organization slug "demo" + демо-пользователи, без поддомена demo.
 */
export type SiteMode = "portal" | "tenant";

export type SiteContext = {
  mode: SiteMode;
  host: string;
  tenantSlug: string | null;
};

function normalizeHost(raw: string) {
  return raw.trim().toLowerCase().split(":")[0] ?? "";
}

export function resolveSiteContext(hostHeader: string | null | undefined): SiteContext {
  const host = normalizeHost(hostHeader ?? "");
  if (!host) {
    return { mode: "portal", host: "localhost", tenantSlug: null };
  }

  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(host)
  ) {
    return { mode: "portal", host, tenantSlug: null };
  }

  const washcore = host.endsWith(".washcore.ru") || host === "washcore.ru";
  if (!washcore) {
    return { mode: "portal", host, tenantSlug: null };
  }

  // Единый портал (включая устаревший demo. — редирект в middleware)
  if (
    host === "washcore.ru" ||
    host === "www.washcore.ru" ||
    host === "demo.washcore.ru" ||
    host === "www.demo.washcore.ru"
  ) {
    return { mode: "portal", host, tenantSlug: null };
  }

  const slug = host.replace(/\.washcore\.ru$/, "");
  if (!slug || slug.includes(".")) {
    return { mode: "portal", host, tenantSlug: null };
  }

  return { mode: "tenant", host, tenantSlug: slug };
}

export async function getSiteContext(): Promise<SiteContext> {
  const h = await headers();
  const host =
    h.get("x-forwarded-host")?.split(",")[0]?.trim() || h.get("host");
  return resolveSiteContext(host);
}
