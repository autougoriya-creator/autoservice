import { resolve } from "path";
import { PrismaClient } from "@prisma/client";

/**
 * SQLite file:./dev.db раньше резолвился по-разному (cwd vs prisma/) —
 * Next и скрипты писали в разные файлы. Нормализуем к абсолютному prisma/dev.db.
 */
function normalizeDatabaseUrl(raw: string | undefined): string | undefined {
  if (!raw) return raw;
  if (!raw.startsWith("file:")) return raw;
  let pathPart = raw.slice("file:".length);
  if (pathPart === "./dev.db" || pathPart === "dev.db") {
    pathPart = "./prisma/dev.db";
  }
  if (pathPart.startsWith("./") || (!pathPart.startsWith("/") && !pathPart.match(/^[A-Za-z]:/))) {
    const abs = resolve(process.cwd(), pathPart.replace(/^\.\//, ""));
    return `file:${abs}`;
  }
  return raw;
}

const databaseUrl = normalizeDatabaseUrl(process.env.DATABASE_URL);
if (databaseUrl) {
  process.env.DATABASE_URL = databaseUrl;
}

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    datasources: databaseUrl ? { db: { url: databaseUrl } } : undefined,
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
