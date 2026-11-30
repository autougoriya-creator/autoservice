-- AlterTable
ALTER TABLE "Organization" ADD COLUMN "trialEndsAt" DATETIME;
ALTER TABLE "Organization" ADD COLUMN "paidUntil" DATETIME;
ALTER TABLE "Organization" ADD COLUMN "billingPlan" TEXT;
