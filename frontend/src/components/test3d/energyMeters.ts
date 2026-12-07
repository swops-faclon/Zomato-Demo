import type { EnergyMeterPeriod } from "@/services/dashboard/energyMeters";
import type { Period } from "@/services/dashboard/period";

/** The energy of every incomer over a period, for the Energy Meters of the 3D page (/api/energy-meters). */
export async function fetchEnergyMeters(period: Period, signal?: AbortSignal): Promise<EnergyMeterPeriod> {
  const response = await fetch(`/api/energy-meters?start=${period.startTime}&end=${period.endTime}`, { cache: "no-store", signal });
  const body = (await response.json().catch(() => null)) as { success?: boolean; data?: EnergyMeterPeriod; error?: string } | null;
  if (!response.ok || !body?.success || !body.data) throw new Error(body?.error || `Request failed (${response.status})`);
  return body.data;
}
