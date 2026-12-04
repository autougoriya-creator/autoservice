import { createHmac, timingSafeEqual } from "crypto";

export type TokenKind = "session" | "2fa" | "phone_grant";

type BasePayload = {
  kind: TokenKind;
  exp: number;
};

export type SessionTokenPayload = BasePayload & {
  kind: "session";
  uid: string;
  sv: number;
};

export type TwoFactorTokenPayload = BasePayload & {
  kind: "2fa";
  uid: string;
  sv: number;
};

export type PhoneGrantTokenPayload = BasePayload & {
  kind: "phone_grant";
  gid: string;
};

type AnyPayload =
  | SessionTokenPayload
  | TwoFactorTokenPayload
  | PhoneGrantTokenPayload;

const DEV_FALLBACK_SECRET =
  "washcore-dev-only-session-secret-change-in-production-env";
const MIN_SECRET_LEN = 32;
let warnedDevFallback = false;

export function getSessionSecret(): Buffer {
  const raw = process.env.SESSION_SECRET?.trim();
  if (raw && raw.length >= MIN_SECRET_LEN) {
    return Buffer.from(raw, "utf8");
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      `SESSION_SECRET must be set in .env and be at least ${MIN_SECRET_LEN} characters long in production.`,
    );
  }

  if (raw && raw.length > 0) {
    if (!warnedDevFallback) {
      warnedDevFallback = true;
      console.warn(
        `[security] SESSION_SECRET is shorter than ${MIN_SECRET_LEN} chars; use a longer secret in production.`,
      );
    }
    return Buffer.from(raw, "utf8");
  }

  if (!warnedDevFallback) {
    warnedDevFallback = true;
    console.warn(
      "[security] SESSION_SECRET is not set — using dev-only fallback secret. Set SESSION_SECRET (>=32 chars) in .env for production.",
    );
  }
  return Buffer.from(DEV_FALLBACK_SECRET, "utf8");
}

function hmacSign(data: string, secret: Buffer): string {
  return createHmac("sha256", secret).update(data).digest("base64url");
}

function signPayload(payload: AnyPayload): string {
  const secret = getSessionSecret();
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url",
  );
  const signingInput = `v1.${body}`;
  const sig = hmacSign(signingInput, secret);
  return `${signingInput}.${sig}`;
}

function verifyPayload<T extends AnyPayload>(
  raw: string | undefined | null,
  expectedKind: T["kind"],
): T | null {
  if (!raw || typeof raw !== "string") return null;
  const parts = raw.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return null;

  let secret: Buffer;
  try {
    secret = getSessionSecret();
  } catch {
    return null;
  }

  const signingInput = `${parts[0]}.${parts[1]}`;
  const expectedSig = hmacSign(signingInput, secret);
  const actualBuf = Buffer.from(parts[2], "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (
    actualBuf.length !== expectedBuf.length ||
    !timingSafeEqual(actualBuf, expectedBuf)
  ) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== "object") return null;
  const rec = parsed as Record<string, unknown>;
  if (rec.kind !== expectedKind) return null;
  if (typeof rec.exp !== "number" || !Number.isFinite(rec.exp)) return null;
  if (rec.exp <= Math.floor(Date.now() / 1000)) return null;

  return parsed as T;
}

export const SESSION_TTL_SEC = 60 * 60 * 24 * 14; // 14 days
export const TWO_FACTOR_TTL_SEC = 60 * 5; // 5 minutes
export const PHONE_GRANT_TTL_SEC = 60 * 15; // 15 minutes

export function signSessionToken(
  userId: string,
  sessionVersion: number,
  ttlSec = SESSION_TTL_SEC,
): string {
  return signPayload({
    kind: "session",
    uid: userId,
    sv: sessionVersion,
    exp: Math.floor(Date.now() / 1000) + ttlSec,
  });
}

export function verifySessionToken(
  raw: string | undefined | null,
): SessionTokenPayload | null {
  const payload = verifyPayload<SessionTokenPayload>(raw, "session");
  if (!payload) return null;
  if (
    typeof payload.uid !== "string" ||
    !payload.uid ||
    typeof payload.sv !== "number" ||
    !Number.isInteger(payload.sv) ||
    payload.sv < 1
  ) {
    return null;
  }
  return payload;
}

export function signTwoFactorToken(
  userId: string,
  sessionVersion: number,
  ttlSec = TWO_FACTOR_TTL_SEC,
): string {
  return signPayload({
    kind: "2fa",
    uid: userId,
    sv: sessionVersion,
    exp: Math.floor(Date.now() / 1000) + ttlSec,
  });
}

export function verifyTwoFactorToken(
  raw: string | undefined | null,
): TwoFactorTokenPayload | null {
  const payload = verifyPayload<TwoFactorTokenPayload>(raw, "2fa");
  if (!payload) return null;
  if (
    typeof payload.uid !== "string" ||
    !payload.uid ||
    typeof payload.sv !== "number" ||
    !Number.isInteger(payload.sv) ||
    payload.sv < 1
  ) {
    return null;
  }
  return payload;
}

export function signPhoneGrantToken(
  grantId: string,
  ttlSec = PHONE_GRANT_TTL_SEC,
): string {
  return signPayload({
    kind: "phone_grant",
    gid: grantId,
    exp: Math.floor(Date.now() / 1000) + ttlSec,
  });
}

export function verifyPhoneGrantToken(
  raw: string | undefined | null,
): PhoneGrantTokenPayload | null {
  const payload = verifyPayload<PhoneGrantTokenPayload>(raw, "phone_grant");
  if (!payload) return null;
  if (typeof payload.gid !== "string" || !payload.gid) return null;
  return payload;
}
