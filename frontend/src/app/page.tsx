import { Suspense } from "react";
import { DashboardLoader } from "@/components/dashboard/DashboardLoader";
import { BmsLoadingScreen } from "@/components/loading/BmsLoadingScreen";

/**
 * Home page: the dashboard layout, built from real components so it fills any
 * window corner to corner and the text keeps its shape. It reads the session,
 * so it streams in.
 */
export default function HomePage() {
  return (
    <>
      {/* Over the page from its first paint until the dashboard is ready (4 seconds at least). */}
      <BmsLoadingScreen />
      <Suspense fallback={null}>
        <DashboardLoader />
      </Suspense>
    </>
  );
}
