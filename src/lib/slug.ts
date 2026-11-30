/** Публичный slug мойки: латиница, цифры, дефис; 2–32 символа. */
export function normalizeWashSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/_/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

const RESERVED = new Set([
  "www",
  "demo",
  "api",
  "app",
  "platform",
  "mail",
  "ftp",
  "cdn",
]);

export function isValidWashSlug(slug: string): boolean {
  if (slug.length < 2 || slug.length > 32) return false;
  if (slug.startsWith("_")) return false;
  if (RESERVED.has(slug)) return false;
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug);
}
