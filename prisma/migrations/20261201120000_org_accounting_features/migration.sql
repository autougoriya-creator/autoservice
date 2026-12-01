-- AlterTable Organization: optional accounting modules
ALTER TABLE "Organization" ADD COLUMN "featureStaffPayroll" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Organization" ADD COLUMN "featureClientLoyalty" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Organization" ADD COLUMN "featureWarehouse" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Organization" ADD COLUMN "featureAdminUpsellBonus" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Organization" ADD COLUMN "clientLoyaltyEarnPercent" INTEGER NOT NULL DEFAULT 5;

-- AlterTable Customer: loyalty balance
ALTER TABLE "Customer" ADD COLUMN "bonusBalanceRub" INTEGER NOT NULL DEFAULT 0;
