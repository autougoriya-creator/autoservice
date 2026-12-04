/** Диагностика: есть ли platform-admin в той же БД, что у приложения. */
import { config } from "dotenv";
import { existsSync } from "fs";
import { resolve } from "path";
import { PrismaClient } from "@prisma/client";
import { verifyPassword } from "../src/lib/password";

const root = process.cwd();
const cliPassword = process.env.PLATFORM_ADMIN_PASSWORD?.trim() || "";
config({ path: resolve(root, ".env"), override: true });

function resolveSqliteUrl(): string {
  const raw = process.env.DATABASE_URL?.trim() || "file:./prisma/dev.db";
  if (!raw.startsWith("file:")) return raw;
  let pathPart = raw.slice("file:".length);
  if (pathPart === "./dev.db" || pathPart === "dev.db") {
    pathPart = "./prisma/dev.db";
  }
  return `file:${resolve(root, pathPart.replace(/^\.\//, ""))}`;
}

const databaseUrl = resolveSqliteUrl();
const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });

async function main() {
  const filePath = databaseUrl.startsWith("file:")
    ? databaseUrl.slice("file:".length)
    : null;
  console.log("DB:", databaseUrl);
  if (filePath) console.log("exists:", existsSync(filePath));

  const candidates = [
    resolve(root, "prisma/dev.db"),
    resolve(root, "dev.db"),
  ];
  for (const p of candidates) {
    console.log(`  ${existsSync(p) ? "YES" : "no "} ${p}`);
  }

  const user = await prisma.user.findUnique({
    where: { email: "platform@washcore.local" },
    include: { memberships: { include: { organization: true } } },
  });

  if (!user) {
    console.log("USER: missing — run ensure-platform-admin.ts");
    process.exit(2);
  }

  console.log("USER: found", user.id);
  console.log(
    "memberships:",
    user.memberships.map((m) => `${m.role}@${m.organization.slug}`).join(", "),
  );
  console.log("has passwordHash:", Boolean(user.passwordHash));
  console.log("sessionVersion:", user.sessionVersion);
  console.log("2FA enabled:", Boolean(user.totpEnabledAt));

  const pwd = cliPassword || process.env.PLATFORM_ADMIN_PASSWORD?.trim();
  if (pwd) {
    console.log(
      "PLATFORM_ADMIN_PASSWORD matches hash:",
      verifyPassword(pwd, user.passwordHash),
    );
  } else {
    console.log("PLATFORM_ADMIN_PASSWORD not in env — skip hash check");
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
