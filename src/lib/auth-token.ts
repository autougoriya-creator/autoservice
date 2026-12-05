import { createHash, randomBytes } from "crypto";
import type { AuthTokenPurpose } from "@prisma/client";
import { prisma } from "@/lib/prisma";

const INVITE_TTL_MS = 1000 * 60 * 60 * 72; // 72 часа
const RESET_TTL_MS = 1000 * 60 * 60; // 1 час
const RESET_MAX_PER_HOUR = 3;

export function hashAuthToken(raw: string): string {
  return createHash("sha256").update(raw, "utf8").digest("hex");
}

export function issueRawAuthToken(): string {
  return randomBytes(32).toString("base64url");
}

function ttlMs(purpose: AuthTokenPurpose): number {
  return purpose === "INVITE" ? INVITE_TTL_MS : RESET_TTL_MS;
}

/** Создаёт одноразовый токен; предыдущие активные того же purpose для user гасятся. */
export async function createAuthToken(
  userId: string,
  purpose: AuthTokenPurpose,
): Promise<{ rawToken: string; expiresAt: Date; id: string }> {
  const rawToken = issueRawAuthToken();
  const tokenHash = hashAuthToken(rawToken);
  const expiresAt = new Date(Date.now() + ttlMs(purpose));

  await prisma.authToken.updateMany({
    where: { userId, purpose, consumedAt: null },
    data: { consumedAt: new Date() },
  });

  const row = await prisma.authToken.create({
    data: { userId, purpose, tokenHash, expiresAt },
  });

  return { rawToken, expiresAt, id: row.id };
}

export type ValidAuthToken = {
  id: string;
  userId: string;
  purpose: AuthTokenPurpose;
  expiresAt: Date;
};

export async function findValidAuthToken(
  rawToken: string,
  purpose?: AuthTokenPurpose,
): Promise<ValidAuthToken | null> {
  const tokenHash = hashAuthToken(rawToken);
  const row = await prisma.authToken.findUnique({ where: { tokenHash } });
  if (!row) return null;
  if (row.consumedAt) return null;
  if (row.expiresAt.getTime() < Date.now()) return null;
  if (purpose && row.purpose !== purpose) return null;
  return {
    id: row.id,
    userId: row.userId,
    purpose: row.purpose,
    expiresAt: row.expiresAt,
  };
}

export async function consumeAuthToken(id: string): Promise<void> {
  await prisma.authToken.update({
    where: { id },
    data: { consumedAt: new Date() },
  });
}

/** Rate limit сброса: не больше N токенов RESET за час на user. */
export async function resetRateLimited(userId: string): Promise<boolean> {
  const since = new Date(Date.now() - 60 * 60 * 1000);
  const count = await prisma.authToken.count({
    where: { userId, purpose: "RESET", createdAt: { gte: since } },
  });
  return count >= RESET_MAX_PER_HOUR;
}

/** Rate limit по email-строке для несуществующих аккаунтов (AuditLog). */
export async function resetEmailRateLimited(email: string): Promise<boolean> {
  const since = new Date(Date.now() - 60 * 60 * 1000);
  const count = await prisma.auditLog.count({
    where: {
      action: "email.reset_requested",
      entityId: email.toLowerCase(),
      createdAt: { gte: since },
    },
  });
  return count >= RESET_MAX_PER_HOUR;
}
