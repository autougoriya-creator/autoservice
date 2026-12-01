import { prisma } from "@/lib/prisma";
import { getOrgFeatures } from "@/lib/org-features";

/** Начислить бонусы клиенту при закрытии ЗН (если модуль включён). */
export async function accrueClientLoyaltyOnClose(opts: {
  organizationId: string;
  customerId: string;
  totalRub: number;
}) {
  if (opts.totalRub <= 0) return 0;

  const features = await getOrgFeatures(opts.organizationId);
  if (!features?.clientLoyalty) return 0;

  const percent = Math.max(
    0,
    Math.min(100, features.clientLoyaltyEarnPercent),
  );
  if (percent <= 0) return 0;

  const credit = Math.round((opts.totalRub * percent) / 100);
  if (credit <= 0) return 0;

  await prisma.customer.updateMany({
    where: {
      id: opts.customerId,
      organizationId: opts.organizationId,
    },
    data: { bonusBalanceRub: { increment: credit } },
  });

  return credit;
}
