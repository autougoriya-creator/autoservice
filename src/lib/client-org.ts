import { getSiteContext } from "@/lib/site-mode";
import { prisma } from "@/lib/prisma";

/**
 * Организация для клиентской регистрации/сброса.
 * tenant-хост → slug; портал washcore.ru → demo (пока единый вход).
 */
export async function resolveClientOrganization(orgSlugParam?: string | null) {
  const site = await getSiteContext();
  const slug =
    (orgSlugParam?.trim().toLowerCase() || null) ??
    site.tenantSlug ??
    "demo";

  const org = await prisma.organization.findUnique({ where: { slug } });
  if (!org) {
    return null;
  }
  return org;
}
