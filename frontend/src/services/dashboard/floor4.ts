/**
 * The 4th floor: its layout only. No cluster, device or sensor is mapped to it yet, so
 * nothing here reads IOsense and every value is empty. The names are the ones written on
 * the 4th-floor layout drawing; the mapping IDs are to come from the customer.
 */
import type { CalloutData, CalloutId, DashboardData } from "./types";

export const FLOOR4 = {
  number: 4,
  name: "4th Floor",
  zones: ["zoneA", "zoneB", "zoneC", "zoneD", "zoneE", "zoneF"] as CalloutId[],
  energyRows: ["SDB S-1 (Incomer No.1)", "SDB S-2 (Incomer No.2)"],
  btuMeters: ["BTU 1", "BTU 2", "BTU 3"],
  ahuCsu: ["AHU(ST1)", "AHU(ST3)", "Cafeteria Csu"],
  vrv: ["Meeting Room-12", "Board Room Unit 1", "Board Room Unit 2", "Board Room Unit 3"],
  yoga: ["ST1 Location", "ST3 Location"],
};

/** Said wherever the 4th floor shows an empty value. */
export const FLOOR4_NOTE = "4th Floor: the cluster and device mapping is pending, so no values are shown.";

const NO_READING = { value: null, unit: "", time: null };

/**
 * The 4th floor's data: the same shape as the 5th floor's, with every value empty and no
 * device behind any name. `base` gives only the time range (and the name of the earlier range).
 */
export function floor4Data(base: DashboardData): DashboardData {
  const zone: CalloutData = { temperature: { ...NO_READING, unit: "°C" }, humidity: { ...NO_READING, unit: "%" } };
  const none = { current: null, previous: null };
  return {
    generatedAt: base.generatedAt,
    period: base.period,
    comparison: { ...base.comparison, currentKwh: null, previousKwh: null, peakKw: none, temperatureC: none },
    kpis: { totalConsumptionKwh: null, demandKw: null, averageTemperature: null },
    callouts: Object.fromEntries(FLOOR4.zones.map((id) => [id, zone])) as Record<CalloutId, CalloutData>,
    energy: {
      totalKwh: null,
      today: { ebKwh: none, dgKwh: none },
      ebKwh: null,
      dgKwh: null,
      rows: FLOOR4.energyRows.map((label) => ({ label, devID: "", ebKwh: null, dgKwh: null })),
    },
    hvac: { totalKwh: null, meters: FLOOR4.btuMeters.map((label) => ({ label, value: null, unit: "kWh" })) },
    vrv: [],
    yoga: [],
    ahuCsu: [],
    runStatus: [],
    ups: [],
  };
}
