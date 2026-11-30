-- CreateTable
CREATE TABLE "PhoneVerifyChallenge" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "organizationId" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "phoneKey" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "dialNumber" TEXT,
    "providerCheckId" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" DATETIME NOT NULL,
    "consumedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "PhoneVerifiedGrant" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "organizationId" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "phoneKey" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "expiresAt" DATETIME NOT NULL,
    "consumedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE INDEX "PhoneVerifyChallenge_organizationId_phoneKey_purpose_idx" ON "PhoneVerifyChallenge"("organizationId", "phoneKey", "purpose");

-- CreateIndex
CREATE INDEX "PhoneVerifyChallenge_expiresAt_idx" ON "PhoneVerifyChallenge"("expiresAt");

-- CreateIndex
CREATE INDEX "PhoneVerifiedGrant_expiresAt_idx" ON "PhoneVerifiedGrant"("expiresAt");
