import { getSiteContext } from "@/lib/site-mode";
import { prisma } from "@/lib/prisma";

/**
 * Организация для клиентской регистрации/сброса/входа.
 * Только tenant-хост ({slug}.washcore.ru) или явный ?org= — без тихого fallback на demo с портала.
 */
export async function resolveClientOrganization(orgSlugParam?: string | null) {
  const site = await getSiteContext();
  const slug =
    orgSlugParam?.trim().toLowerCase() || site.tenantSlug || null;

  if (!slug) {
    return null;
  }

  const org = await prisma.organization.findUnique({ where: { slug } });
  if (!org || org.archivedAt) {
    return null;
  }
  return org;
}
