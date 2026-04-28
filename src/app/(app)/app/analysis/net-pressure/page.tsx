import { NetPressureWorkspaceV3 } from "@/features/net-pressure/components/net-pressure-workspace-v3";

export const dynamic = "force-dynamic";

export default function NetPressurePage() {
  return (
    <>
      <style dangerouslySetInnerHTML={{
        __html: `
        .main-container { overflow: hidden !important; }
        .main-container > div { padding: 0 !important; height: 100% !important; margin: 0 !important; }
      `}} />
      <div className="h-full w-full flex flex-col bg-[color:var(--background)]">
        <NetPressureWorkspaceV3 />
      </div>
    </>
  );
}
