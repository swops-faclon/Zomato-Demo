import { Suspense } from "react";
import { DashboardLoader } from "@/components/dashboard/DashboardLoader";

/**
 * Home page: the dashboard layout, built from real components so it fills any
 * window corner to corner and the text keeps its shape. It reads the session,
 * so it streams in.
 */
export default function HomePage() {
  return (
    <Suspense fallback={null}>
      <DashboardLoader />
    </Suspense>
  );
}
