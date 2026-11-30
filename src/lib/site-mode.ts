import { headers } from "next/headers";

/**
 * marketing — корень washcore.ru (витрина).
 * tenant — рабочая точка: demo.washcore.ru и {slug}.washcore.ru.
 */
export type SiteMode = "marketing" | "tenant";

export type SiteContext = {
  mode: SiteMode;
  host: string;
  /** Поддомен кабинета: demo, sever, …; null на витрине */
  tenantSlug: string | null;
};

function normalizeHost(raw: string) {
  return raw.trim().toLowerCase().split(":")[0] ?? "";
}

/** Разбор Host без запроса — удобно в тестах и middleware. */
export function resolveSiteContext(hostHeader: string | null | undefined): SiteContext {
  const host = normalizeHost(hostHeader ?? "");
  if (!host) {
    return { mode: "tenant", host: "localhost", tenantSlug: "demo" };
  }

  // Локалка и прямой IP VPS — тестовый тенант demo
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(host)
  ) {
    return { mode: "tenant", host, tenantSlug: "demo" };
  }

  const washcore = host.endsWith(".washcore.ru") || host === "washcore.ru";
  if (!washcore) {
    return { mode: "marketing", host, tenantSlug: null };
  }

  // Корень — витрина продукта (не кабинет)
  if (host === "washcore.ru" || host === "www.washcore.ru") {
    return { mode: "marketing", host, tenantSlug: null };
  }

  // demo.washcore.ru — обычная рабочая точка тестового контура
  if (host === "demo.washcore.ru" || host === "www.demo.washcore.ru") {
    return { mode: "tenant", host, tenantSlug: "demo" };
  }

  const slug = host.replace(/\.washcore\.ru$/, "");
  if (!slug || slug.includes(".")) {
    return { mode: "marketing", host, tenantSlug: null };
  }

  return { mode: "tenant", host, tenantSlug: slug };
}

export async function getSiteContext(): Promise<SiteContext> {
  const h = await headers();
  const host =
    h.get("x-forwarded-host")?.split(",")[0]?.trim() || h.get("host");
  return resolveSiteContext(host);
}
