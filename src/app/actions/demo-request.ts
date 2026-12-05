"use server";

import { headers } from "next/headers";
import { toRuE164 } from "@/lib/phone-ru";
import { prisma } from "@/lib/prisma";

export type DemoRequestState = {
  error: string | null;
  ok?: boolean;
};

const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_PER_IP = 3;
const RATE_MAX_PER_CONTACT = 2;

function isValidEmail(raw: string): boolean {
  if (raw.length < 5 || raw.length > 120) return false;
  // Простая проверка: local@domain.tld без пробелов
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw);
}

async function clientIp(): Promise<string | null> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (forwarded) return forwarded.slice(0, 64);
  const real = h.get("x-real-ip")?.trim();
  if (real) return real.slice(0, 64);
  return null;
}

export async function submitDemoRequest(
  _prev: DemoRequestState,
  formData: FormData,
): Promise<DemoRequestState> {
  const name = String(formData.get("name") ?? "").trim();
  const phoneRaw = String(formData.get("phone") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();

  if (name.length < 2) {
    return { error: "Укажите имя." };
  }
  if (name.length > 80) {
    return { error: "Имя слишком длинное." };
  }

  const phone = toRuE164(phoneRaw);
  if (!phone) {
    return { error: "Укажите телефон в формате +7 9XX XXX-XX-XX." };
  }

  if (!isValidEmail(email)) {
    return { error: "Укажите корректный email." };
  }

  const ip = await clientIp();
  const since = new Date(Date.now() - RATE_WINDOW_MS);

  if (ip) {
    const ipCount = await prisma.demoRequest.count({
      where: { ip, createdAt: { gte: since } },
    });
    if (ipCount >= RATE_MAX_PER_IP) {
      return {
        error: "Слишком много заявок. Попробуйте через 15 минут.",
      };
    }
  }

  const contactCount = await prisma.demoRequest.count({
    where: {
      createdAt: { gte: since },
      OR: [{ email }, { phone }],
    },
  });
  if (contactCount >= RATE_MAX_PER_CONTACT) {
    return {
      error: "Заявка с этими данными уже отправлена. Мы перезвоним.",
    };
  }

  await prisma.demoRequest.create({
    data: { name, phone, email, ip },
  });

  return { error: null, ok: true };
}
