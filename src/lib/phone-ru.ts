import { normalizePhone, phoneDigits, phoneKey } from "@/lib/phone";

/** E.164 для РФ: +7XXXXXXXXXX */
export function toRuE164(raw: string): string | null {
  const key = phoneKey(raw);
  if (key.length !== 10) return null;
  if (!key.startsWith("9")) return null;
  return `+7${key}`;
}

export function formatRuPhoneDisplay(raw: string): string {
  const key = phoneKey(raw);
  if (key.length !== 10) return normalizePhone(raw) || raw;
  return `+7 ${key.slice(0, 3)} ${key.slice(3, 6)}-${key.slice(6, 8)}-${key.slice(8)}`;
}

export function samePhone(a: string, b: string): boolean {
  return phoneKey(a) === phoneKey(b) && phoneKey(a).length >= 10;
}

export { phoneDigits, phoneKey, normalizePhone };
