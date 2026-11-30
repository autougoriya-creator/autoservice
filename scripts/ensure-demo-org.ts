/**
 * Гарантирует org slug=demo в текущей SQLite (витрина).
 * Не трогает пользователей, только organization.
 */
import { config } from "dotenv";
import { resolve } from "path";
import { PrismaClient } from "@prisma/client";

const root = process.cwd();
config({ path: resolve(root, ".env"), override: true });

function resolveSqliteUrl(): string {
  const raw = process.env.DATABASE_URL?.trim() || "file:./prisma/dev.db";
  if (!raw.startsWith("file:")) return raw;
  let pathPart = raw.slice("file:".length);
  if (pathPart === "./dev.db" || pathPart === "dev.db") pathPart = "./prisma/dev.db";
  return `file:${resolve(root, pathPart.replace(/^\.\//, ""))}`;
}

const databaseUrl = resolveSqliteUrl();
const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });

async function main() {
  const org = await prisma.organization.upsert({
    where: { slug: "demo" },
    create: {
      name: "Автомойка Север (demo)",
      slug: "demo",
      workOrderSeq: 0,
      adminUpsellBonusPercent: 15,
      trialEndsAt: null,
      paidUntil: null,
    },
    update: {},
  });
  console.log("OK demo org:", org.id, org.name, databaseUrl);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
