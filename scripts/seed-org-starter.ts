/**
 * Каркас мойки без demo-мусора: пост, классы, базовый прайс.
 *
 *   npx tsx scripts/seed-org-starter.ts sever
 */
import { config } from "dotenv";
import { resolve } from "path";
import { PrismaClient } from "@prisma/client";
import { seedWashStarter } from "../src/lib/org-starter";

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
  const slug = (process.argv[2] || "").trim().toLowerCase();
  if (!slug) {
    console.error("Usage: npx tsx scripts/seed-org-starter.ts <slug>");
    process.exit(1);
  }
  const org = await prisma.organization.findUnique({ where: { slug } });
  if (!org) {
    console.error(`Мойка ${slug} не найдена`);
    process.exit(1);
  }
  const result = await seedWashStarter(prisma, org.id);
  console.log(`OK starter for ${org.name} (${slug}):`, result);
  console.log("DB:", databaseUrl);
  console.log(
    "Дальше: Персонал (STAFF) → График смен → клиент на https://" +
      slug +
      ".washcore.ru/register",
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
