import "server-only";
import { getLastDataPoints, type DeviceSensorPair, type LastDataPoint } from "@/services/iosense";
import { UPS_PAGE, UPS_STATUS_SENSOR, UPS_UNITS } from "./config";
import { upsState } from "./runStatus";
import type { UpsDetail, UpsPhaseRow, UpsReading } from "./ups";

export const upsUnit = (id: string) => UPS_UNITS.find((u) => u.id === id);

/** Every sensor of one UPS's page. */
function sensorsOf(extended: boolean): string[] {
  const { phases, frequency, battery, mode } = UPS_PAGE;
  return [
    UPS_STATUS_SENSOR,
    ...phases.flatMap((row) => row.sensors),
    ...Object.values(frequency),
    ...Object.values(battery),
    mode,
    ...(extended ? [...UPS_PAGE.extended.battery, ...UPS_PAGE.extended.flags].map((x) => x.sensor) : []),
  ];
}

/**
 * The readings of one UPS's page, in one IOsense request. Without a token
 * (signed out) the same shape comes back with no values.
 */
export async function getUpsDetail(token: string | null, id: string): Promise<UpsDetail | null> {
  const unit = upsUnit(id);
  if (!unit) return null;
  const pairs: DeviceSensorPair[] = sensorsOf(unit.extended).map((sensor) => ({ devID: unit.devID, sensor }));
  const points = token ? await getLastDataPoints(token, pairs) : [];
  const latest = new Map<string, LastDataPoint>(points.filter((p) => p.devID === unit.devID).map((p) => [p.sensor, p]));
  let newest: string | null = null;
  const read = (sensor: string): UpsReading => {
    const point = latest.get(sensor);
    const value = typeof point?.value === "number" && Number.isFinite(point.value) ? point.value : null;
    if (value !== null && point?.time && point.time !== "N/A" && (!newest || point.time > newest)) newest = point.time;
    return { sensor, value };
  };
  const known = (readings: UpsReading[]) => readings.map((r) => r.value).filter((v): v is number => v !== null);

  const phases: UpsPhaseRow[] = UPS_PAGE.phases.map(({ sensors, ...row }) => ({
    ...row,
    values: [read(sensors[0]), read(sensors[1]), read(sensors[2])],
  }));
  const load = known(phases.find((row) => row.key === "outputLoad")!.values);
  const power = known(phases.find((row) => row.key === "outputPower")!.values);
  const network = read(UPS_STATUS_SENSOR);
  const { frequency, battery } = UPS_PAGE;

  const detail: UpsDetail = {
    id: unit.id,
    label: unit.label,
    devID: unit.devID,
    network,
    status: token ? upsState(network.value) : null,
    phases,
    loadPercent: load.length ? load.reduce((a, b) => a + b, 0) / load.length : null,
    outputKw: power.length ? power.reduce((a, b) => a + b, 0) : null,
    frequency: { input: read(frequency.input), output: read(frequency.output), bypass: read(frequency.bypass) },
    battery: { positive: read(battery.positive), negative: read(battery.negative) },
    mode: read(UPS_PAGE.mode),
    time: null,
    generatedAt: new Date().toISOString(),
  };
  if (unit.extended) {
    detail.extended = {
      battery: UPS_PAGE.extended.battery.map(({ sensor, ...x }) => ({ ...x, ...read(sensor) })),
      flags: UPS_PAGE.extended.flags.map(({ sensor, ...x }) => ({ ...x, ...read(sensor) })),
    };
  }
  detail.time = newest;
  return detail;
}
