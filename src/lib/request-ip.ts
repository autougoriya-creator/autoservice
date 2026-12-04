import { headers } from "next/headers";

function cleanIp(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const first = raw.split(",")[0]?.trim() ?? "";
  if (!first) return null;
  return first.slice(0, 64);
}

export async function getClientIp(): Promise<string> {
  try {
    const h = await headers();
    return (
      cleanIp(h.get("cf-connecting-ip")) ||
      cleanIp(h.get("x-real-ip")) ||
      cleanIp(h.get("x-forwarded-for")) ||
      "local"
    );
  } catch {
    return "local";
  }
}
