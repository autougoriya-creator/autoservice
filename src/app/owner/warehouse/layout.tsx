import { assertFeatureOrRedirect, requireOrgFeatures } from "@/lib/org-features";
import { orgIdOf, requireManagementSession } from "@/lib/tenant";

export default async function WarehouseLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireManagementSession();
  const features = await requireOrgFeatures(orgIdOf(session));
  assertFeatureOrRedirect(features, "warehouse");
  return children;
}
