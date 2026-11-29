import { headers } from "next/headers";

/** demo.washcore.ru — витрина демо; {client}.washcore.ru — кабинет мойки. */
export type SiteMode = "demo" | "tenant";

export type SiteContext = {
  mode: SiteMode;
  host: string;
  /** Поддомен кабинета, например sever; null для demo / localhost / IP */
  tenantSlug: string | null;
};

function normalizeHost(raw: string) {
  return raw.trim().toLowerCase().split(":")[0] ?? "";
}

/** Разбор Host без запроса — удобно в тестах и middleware. */
export function resolveSiteContext(hostHeader: string | null | undefined): SiteContext {
  const host = normalizeHost(hostHeader ?? "");
  if (!host) {
    return { mode: "demo", host: "localhost", tenantSlug: null };
  }

  // Локалка и прямой IP демо-VPS — режим демо
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(host)
  ) {
    return { mode: "demo", host, tenantSlug: null };
  }

  const washcore = host.endsWith(".washcore.ru") || host === "washcore.ru";
  if (!washcore) {
    // Неизвестный хост — безопасный дефолт: демо-вход
    return { mode: "demo", host, tenantSlug: null };
  }

  if (host === "washcore.ru" || host === "www.washcore.ru") {
    return { mode: "demo", host, tenantSlug: null };
  }

  if (host === "demo.washcore.ru" || host === "www.demo.washcore.ru") {
    return { mode: "demo", host, tenantSlug: null };
  }

  const slug = host.replace(/\.washcore\.ru$/, "");
  if (!slug || slug.includes(".")) {
    return { mode: "demo", host, tenantSlug: null };
  }

  return { mode: "tenant", host, tenantSlug: slug };
}

export async function getSiteContext(): Promise<SiteContext> {
  const h = await headers();
  const host =
    h.get("x-forwarded-host")?.split(",")[0]?.trim() || h.get("host");
  return resolveSiteContext(host);
}
