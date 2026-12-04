import { createHash, randomInt, timingSafeEqual } from "crypto";

export type VerifyChannel = "mock" | "call" | "sms";

export type StartVerifyOutcome =
  | {
      ok: true;
      channel: VerifyChannel;
      dialNumber: string | null;
      providerCheckId: string | null;
      /** Только на демо-хосте / в dev-режиме */
      demoCode: string | null;
      code: string;
      isMock: boolean;
    }
  | {
      ok: false;
      reason: "not_configured" | "provider_failed";
    };

function hashOtp(code: string): string {
  return createHash("sha256").update(`washcore-otp:${code}`).digest("hex");
}

export function otpCodeHash(code: string): string {
  return hashOtp(code);
}

export function otpCodesMatch(code: string, storedHash: string): boolean {
  const actual = Buffer.from(hashOtp(code), "utf8");
  const expected = Buffer.from(storedHash, "utf8");
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

function generateCode(): string {
  return String(randomInt(100000, 999999));
}

function apiId(): string | null {
  const id = process.env.SMS_RU_API_ID?.trim();
  return id || null;
}

/**
 * Старт подтверждения номера.
 * В проде (allowMock=false): при отсутствии SMS_RU_API_ID или сбое провайдера
 * возвращается ошибка (никакого учебного/mock режима).
 * На демо-хосте (allowMock=true): допускается mock с кодом на экране.
 */
export async function startPhoneVerify(
  phoneE164: string,
  opts: { allowMock: boolean },
): Promise<StartVerifyOutcome> {
  const code = generateCode();
  const key = apiId();

  if (!key) {
    if (!opts.allowMock) {
      return { ok: false, reason: "not_configured" };
    }
    return {
      ok: true,
      channel: "mock",
      dialNumber: null,
      providerCheckId: null,
      demoCode: code,
      code,
      isMock: true,
    };
  }

  try {
    const callRes = await fetch("https://sms.ru/callcheck/add", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        api_id: key,
        phone: phoneE164.replace(/\D/g, ""),
        json: "1",
      }),
      signal: AbortSignal.timeout(12_000),
    });
    const callJson = (await callRes.json()) as {
      status?: string;
      check_id?: string;
      call_phone?: string;
      call_phone_pretty?: string;
    };
    if (callJson.status === "OK" && callJson.check_id) {
      return {
        ok: true,
        channel: "call",
        dialNumber: callJson.call_phone_pretty || callJson.call_phone || null,
        providerCheckId: String(callJson.check_id),
        demoCode: null,
        code,
        isMock: false,
      };
    }
  } catch {
    // fallback SMS below
  }

  try {
    const smsRes = await fetch("https://sms.ru/sms/send", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        api_id: key,
        to: phoneE164.replace(/\D/g, ""),
        msg: `WashCore код: ${code}`,
        json: "1",
      }),
      signal: AbortSignal.timeout(12_000),
    });
    const smsJson = (await smsRes.json()) as { status?: string };
    if (smsJson.status === "OK") {
      return {
        ok: true,
        channel: "sms",
        dialNumber: null,
        providerCheckId: null,
        demoCode: null,
        code,
        isMock: false,
      };
    }
  } catch {
    // provider failed
  }

  if (opts.allowMock) {
    return {
      ok: true,
      channel: "mock",
      dialNumber: null,
      providerCheckId: null,
      demoCode: code,
      code,
      isMock: true,
    };
  }

  return { ok: false, reason: "provider_failed" };
}

/** Проверка callcheck у SMS.ru (клиент уже позвонил). */
export async function checkCallVerified(
  providerCheckId: string,
): Promise<boolean> {
  const key = apiId();
  if (!key) return false;
  try {
    const res = await fetch("https://sms.ru/callcheck/status", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        api_id: key,
        check_id: providerCheckId,
        json: "1",
      }),
      signal: AbortSignal.timeout(12_000),
    });
    const json = (await res.json()) as {
      status?: string;
      check_status?: number | string;
    };
    // 401 = номер подтверждён (по доке SMS.ru callcheck)
    return json.status === "OK" && String(json.check_status) === "401";
  } catch {
    return false;
  }
}
