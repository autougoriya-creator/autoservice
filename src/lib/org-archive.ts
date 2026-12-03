import type { Prisma } from "@prisma/client";

export const PROTECTED_WASH_SLUGS: ReadonlySet<string> = new Set([
  "demo",
  "_platform",
]);

export type OrgArchiveFields = { archivedAt: Date | null };

export function isOrgArchived(org: OrgArchiveFields): boolean {
  return org.archivedAt != null;
}

/** Год хранения в архиве, затем мойку можно удалить. */
export function archiveDeleteAfter(archivedAt: Date): Date {
  const d = new Date(archivedAt);
  d.setFullYear(d.getFullYear() + 1);
  return d;
}

export function archiveDaysLeft(archivedAt: Date, now = new Date()): number {
  const ms = archiveDeleteAfter(archivedAt).getTime() - now.getTime();
  return Math.max(0, Math.ceil(ms / 86_400_000));
}

export function canDeleteArchived(archivedAt: Date, now = new Date()): boolean {
  return now.getTime() >= archiveDeleteAfter(archivedAt).getTime();
}

/**
 * Полное стирание мойки: данные, memberships и сама Organization.
 * Пользователи удаляются, только если больше нигде не состоят в мойках.
 */
export async function deleteOrganizationCascade(
  tx: Prisma.TransactionClient,
  orgId: string,
): Promise<string[]> {
  const members = await tx.membership.findMany({
    where: { organizationId: orgId },
    select: { userId: true },
  });
  const candidateUserIds = [...new Set(members.map((m) => m.userId))];

  await tx.bookingLine.deleteMany({ where: { organizationId: orgId } });
  await tx.booking.deleteMany({ where: { organizationId: orgId } });

  await tx.stockMovement.deleteMany({ where: { organizationId: orgId } });
  await tx.workOrderLine.deleteMany({
    where: { workOrder: { organizationId: orgId } },
  });
  await tx.workOrder.deleteMany({ where: { organizationId: orgId } });
  await tx.order.deleteMany({ where: { organizationId: orgId } });

  await tx.serviceFluidNorm.deleteMany({ where: { organizationId: orgId } });
  await tx.serviceClassPrice.deleteMany({ where: { organizationId: orgId } });
  await tx.service.deleteMany({ where: { organizationId: orgId } });
  await tx.fluidSku.deleteMany({ where: { organizationId: orgId } });

  await tx.vehicle.deleteMany({ where: { organizationId: orgId } });
  await tx.vehicleModel.deleteMany({ where: { organizationId: orgId } });
  await tx.vehicleMake.deleteMany({ where: { organizationId: orgId } });
  await tx.customer.deleteMany({ where: { organizationId: orgId } });
  await tx.vehicleClass.deleteMany({ where: { organizationId: orgId } });

  await tx.postAssignment.deleteMany({ where: { organizationId: orgId } });
  await tx.staffShift.deleteMany({ where: { organizationId: orgId } });
  await tx.staffProfile.deleteMany({ where: { organizationId: orgId } });
  await tx.servicePost.deleteMany({ where: { organizationId: orgId } });

  await tx.phoneVerifyChallenge.deleteMany({ where: { organizationId: orgId } });
  await tx.phoneVerifiedGrant.deleteMany({ where: { organizationId: orgId } });

  await tx.membership.deleteMany({ where: { organizationId: orgId } });
  await tx.organization.delete({ where: { id: orgId } });

  return candidateUserIds;
}

/** Пользователи без единой membership после удаления мойки (PII не оставляем). */
export async function deleteOrphanUsers(
  client: Prisma.TransactionClient,
  userIds: string[],
): Promise<number> {
  let removed = 0;
  for (const userId of userIds) {
    const left = await client.membership.count({ where: { userId } });
    if (left > 0) continue;
    try {
      await client.user.delete({ where: { id: userId } });
      removed += 1;
    } catch (error) {
      console.error("deleteOrphanUsers", userId, error);
    }
  }
  return removed;
}
