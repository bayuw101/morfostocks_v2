import { NetPressureWorkspaceV3 } from "@/features/net-pressure/components/net-pressure-workspace-v3";
import { NetPressureWorkspaceV4 } from "@/features/net-pressure/components/net-pressure-workspace-v4";

export const dynamic = "force-dynamic";

export default function NetPressurePage() {
  return <NetPressureWorkspaceV3 />;
}
