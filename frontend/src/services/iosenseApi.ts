// Browser-side helper: pull IOsense data through this app's own /api/iosense route.
// Use from client components; server components call services/iosense directly.

export type IOsenseFunctionId =
  | "getUserDetails"
  | "findUserDevices"
  | "getLastDataPoints"
  | "getDataByTimeRange"
  | "getAutoDownSampledData"
  | "getWidgetData"
  | "fetchUserInsights"
  | "fetchInsightResults";

/** Runs one IOsense function. An expired session sends the user back to sign in. */
export async function pullIOsenseData<T>(
  functionId: IOsenseFunctionId,
  params: Record<string, unknown> = {},
  signal?: AbortSignal,
): Promise<T> {
  const res = await fetch(`/api/iosense/${functionId}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
    signal,
  });
  const json = (await res.json().catch(() => null)) as
    | { success: boolean; data?: T; error?: string }
    | null;

  if (res.status === 401) {
    // A route handler (clears the cookie), not a page, so a full navigation is required.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/api/auth/logout?reason=expired");
    throw new Error("Session expired");
  }
  if (!res.ok || !json?.success) {
    throw new Error(json?.error || `Request failed (HTTP ${res.status})`);
  }
  return json.data as T;
}
