import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "crypto";
import { getSessionSecret } from "@/lib/session-token";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const TOTP_PERIOD_SEC = 30;
const TOTP_DIGITS = 6;

export function encodeBase32(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function decodeBase32(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[\s=-]/g, "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) {
      throw new Error("Invalid Base32 character");
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(): string {
  return encodeBase32(randomBytes(20));
}

export function formatTotpSecret(secret: string): string {
  return secret.replace(/(.{4})/g, "$1 ").trim();
}

export function buildOtpAuthUri(opts: {
  secret: string;
  email: string;
  issuer?: string;
}): string {
  const issuer = opts.issuer ?? "WashCore";
  const label = encodeURIComponent(`${issuer}:${opts.email}`);
  const params = new URLSearchParams({
    secret: opts.secret,
    issuer,
    algorithm: "SHA1",
    digits: String(TOTP_DIGITS),
    period: String(TOTP_PERIOD_SEC),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

export function currentTotpStep(nowMs = Date.now()): number {
  return Math.floor(nowMs / 1000 / TOTP_PERIOD_SEC);
}

export function generateTotpCode(secretBase32: string, step: number): string {
  const key = decodeBase32(secretBase32);
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hmac = createHmac("sha1", key).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const codeInt =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(codeInt % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, "0");
}

export function verifyTotpCode(
  secretBase32: string,
  rawCode: string,
  opts?: { nowMs?: number; window?: number; lastStep?: number | null },
): { valid: true; step: number } | { valid: false } {
  const code = rawCode.replace(/[\s-]/g, "");
  if (!/^\d{6}$/.test(code)) return { valid: false };

  const nowStep = currentTotpStep(opts?.nowMs);
  const window = opts?.window ?? 1;
  const lastStep = opts?.lastStep ?? null;
  const candidateBuf = Buffer.from(code, "utf8");

  for (let delta = -window; delta <= window; delta++) {
    const step = nowStep + delta;
    if (step < 0) continue;
    if (lastStep !== null && step <= lastStep) continue;
    const expected = generateTotpCode(secretBase32, step);
    const expectedBuf = Buffer.from(expected, "utf8");
    if (
      candidateBuf.length === expectedBuf.length &&
      timingSafeEqual(candidateBuf, expectedBuf)
    ) {
      return { valid: true, step };
    }
  }
  return { valid: false };
}

function deriveEncryptionKey(): Buffer {
  return createHmac("sha256", getSessionSecret())
    .update("washcore-totp-secret-enc-v1")
    .digest();
}

export function encryptTotpSecret(plaintext: string): string {
  const key = deriveEncryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `gcm1.${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function decryptTotpSecret(ciphertext: string): string {
  const parts = ciphertext.split(".");
  if (parts.length !== 4 || parts[0] !== "gcm1") {
    throw new Error("Unsupported encrypted TOTP format");
  }
  const key = deriveEncryptionKey();
  const iv = Buffer.from(parts[1], "base64url");
  const tag = Buffer.from(parts[2], "base64url");
  const data = Buffer.from(parts[3], "base64url");
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString(
    "utf8",
  );
}

type RecoveryEntry = { s: string; h: string };

function normalizeRecoveryCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function hashSingleRecovery(normalized: string, saltHex: string): string {
  return createHash("sha256")
    .update(`washcore-recovery:${saltHex}:${normalized}`)
    .digest("hex");
}

export function generateRecoveryCodes(count = 8): string[] {
  const codes: string[] = [];
  const alphabetLen = RECOVERY_ALPHABET.length;
  for (let i = 0; i < count; i++) {
    const bytes = randomBytes(8);
    let raw = "";
    for (let j = 0; j < 8; j++) {
      raw += RECOVERY_ALPHABET[bytes[j] % alphabetLen];
    }
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4)}`);
  }
  return codes;
}

export function hashRecoveryCodes(codes: string[]): string {
  const entries: RecoveryEntry[] = codes.map((code) => {
    const salt = randomBytes(16).toString("hex");
    const norm = normalizeRecoveryCode(code);
    return { s: salt, h: hashSingleRecovery(norm, salt) };
  });
  return JSON.stringify(entries);
}

function parseRecoveryEntries(
  hashesJson: string | null | undefined,
): RecoveryEntry[] {
  if (!hashesJson) return [];
  try {
    const parsed = JSON.parse(hashesJson);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (e): e is RecoveryEntry =>
        Boolean(e) &&
        typeof e === "object" &&
        typeof (e as RecoveryEntry).s === "string" &&
        typeof (e as RecoveryEntry).h === "string",
    );
  } catch {
    return [];
  }
}

export function countRecoveryCodes(
  hashesJson: string | null | undefined,
): number {
  return parseRecoveryEntries(hashesJson).length;
}

export function verifyAndConsumeRecoveryCode(
  rawCode: string,
  hashesJson: string | null | undefined,
):
  | { matched: true; remainingHashesJson: string; remainingCount: number }
  | { matched: false } {
  const norm = normalizeRecoveryCode(rawCode);
  if (norm.length !== 8) return { matched: false };

  const entries = parseRecoveryEntries(hashesJson);
  let matchIndex = -1;
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const actual = Buffer.from(hashSingleRecovery(norm, entry.s), "hex");
    const expected = Buffer.from(entry.h, "hex");
    if (
      actual.length === expected.length &&
      timingSafeEqual(actual, expected)
    ) {
      matchIndex = i;
      break;
    }
  }

  if (matchIndex === -1) return { matched: false };
  const remaining = entries.filter((_, idx) => idx !== matchIndex);
  return {
    matched: true,
    remainingHashesJson: JSON.stringify(remaining),
    remainingCount: remaining.length,
  };
}
