import { StaffReleasePortal } from "@/components/results/staff-release-portal";

export default async function StaffReleaseResultPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <StaffReleasePortal token={token} />;
}
