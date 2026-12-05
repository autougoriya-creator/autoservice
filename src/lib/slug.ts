/** Публичный slug мойки: латиница, цифры, дефис; 2–32 символа. */

const RU_TO_LAT: Record<string, string> = {
  а: "a",
  б: "b",
  в: "v",
  г: "g",
  д: "d",
  е: "e",
  ё: "e",
  ж: "zh",
  з: "z",
  и: "i",
  й: "y",
  к: "k",
  л: "l",
  м: "m",
  н: "n",
  о: "o",
  п: "p",
  р: "r",
  с: "s",
  т: "t",
  у: "u",
  ф: "f",
  х: "h",
  ц: "ts",
  ч: "ch",
  ш: "sh",
  щ: "sch",
  ъ: "",
  ы: "y",
  ь: "",
  э: "e",
  ю: "yu",
  я: "ya",
};

export function normalizeWashSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/_/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Транслит RU→латиница + kebab-case для поддомена. */
export function slugifyWashName(name: string): string {
  const lower = name.trim().toLowerCase();
  let out = "";
  for (const ch of lower) {
    if (RU_TO_LAT[ch] !== undefined) {
      out += RU_TO_LAT[ch];
    } else if (/[a-z0-9]/.test(ch)) {
      out += ch;
    } else if (/[\s_/.,—–-]+/.test(ch) || ch === "«" || ch === "»" || ch === '"') {
      out += "-";
    }
  }
  return normalizeWashSlug(out).slice(0, 32).replace(/-$/g, "");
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

export function isReservedWashSlug(slug: string): boolean {
  return RESERVED.has(slug);
}
