import { headers } from "next/headers";

/**
 * portal — washcore.ru: приветствие сервиса + вход сотрудников.
 * tenant — {slug}.washcore.ru: клиенты этой мойки (в т.ч. demo.).
 */
export type SiteMode = "portal" | "tenant";

export type SiteContext = {
  mode: SiteMode;
  host: string;
  tenantSlug: string | null;
};

function normalizeHost(raw: string) {
  return (raw.trim().toLowerCase().split(":")[0] ?? "").replace(/\.$/, "");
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

  if (host === "washcore.ru" || host === "www.washcore.ru") {
    return { mode: "portal", host, tenantSlug: null };
  }

  if (!host.endsWith(".washcore.ru")) {
    return { mode: "portal", host, tenantSlug: null };
  }

  // demo.washcore.ru → slug demo; ivanova.washcore.ru → ivanova
  const slug = host.replace(/\.washcore\.ru$/, "").replace(/^www\./, "");
  if (!slug || slug.includes(".") || slug.startsWith("_")) {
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
