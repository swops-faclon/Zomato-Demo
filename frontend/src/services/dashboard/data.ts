import "server-only";
import {
  getLastDataPoints,
  getWidgetData,
  IOsenseError,
  type DeviceSensorPair,
  type LastDataPoint,
  type WidgetConfig,
  type WidgetData,
} from "@/services/iosense";
import { SITE_TIMEZONE, SITE_UTC_OFFSET_MS, UPS_STATUS_SENSOR, YOGA_ON_ABOVE, YOGA_REALTIME_MS, ZONE_IDS } from "./config";
import { BUILT_IN, BUILT_IN_LISTS, zoneDetailOf, type Floor5Config, type Floor5Group } from "./floor5Config";
import { controlMode, deltaT } from "./ahu";
import { runState, upsState } from "./runStatus";
import { csuMode, tripState } from "./csu";
import { purifierStatus, yogaCounts } from "./yoga";
import { clusterIdsFor } from "./clusters";
import { comparisonPeriod, DEFAULT_PRESET, periodProblem, presetPeriod, type Period } from "./period";
import type {
  CalloutData,
  CalloutId,
  DashboardData,
  Reading,
  RunStatusItem,
  StatusItem,
} from "./types";

const EMPTY: Reading = { value: null, unit: "", time: null };

/** The picked time range cannot be used; the message is safe to show. */
export class PeriodError extends Error {}

const sum = (values: (number | null)[]): number | null => {
  const known = values.filter((v): v is number => v !== null);
  return known.length ? known.reduce((a, b) => a + b, 0) : null;
};
const mean = (values: (number | null)[]): number | null => {
  const known = values.filter((v): v is number => v !== null);
  return known.length ? known.reduce((a, b) => a + b, 0) / known.length : null;
};

/** Every device/sensor pair the dashboard shows as a "latest value". */
function latestValuePairs(config: Floor5Config): DeviceSensorPair[] {
  const { CLIMATE_DEVICES, CLIMATE_SENSORS, LEAK_DEVICES, LEAK_SENSOR_OF, HYDROGEN, ENERGY_METERS, YOGA_LOCATIONS, VRV_UNITS, CSU, RUN_STATUS_UNITS, CSU_MONITOR, UPS_UNITS } = config;
  const pairs: DeviceSensorPair[] = [];
  // A unit that was added in EDIT LAYOUT reads nothing until its device and sensors are mapped.
  const add = (devID: string, ...sensors: string[]) =>
    sensors.forEach((sensor) => {
      if (devID && sensor) pairs.push({ devID, sensor });
    });

  (Object.entries(CLIMATE_DEVICES) as [CalloutId, string][]).forEach(([id, devID]) => add(devID, CLIMATE_SENSORS[id]!.temperature, CLIMATE_SENSORS[id]!.humidity));
  (Object.entries(LEAK_DEVICES) as [CalloutId, string][]).forEach(([id, devID]) => add(devID, LEAK_SENSOR_OF[id]!));
  add(HYDROGEN.devID, HYDROGEN.sensor);
  ENERGY_METERS.forEach((m) => add(m.devID, m.power));
  YOGA_LOCATIONS.forEach((y) => add(y.devID, ...(y.purifiers ?? []).map((p) => p.sensor)));
  VRV_UNITS.forEach((u) => add(u.devID, u.room, u.setPoint, u.error, u.power));
  add(CSU.devID, CSU.on, CSU.off, CSU.trip, CSU.st1Auto, CSU.st1Manual, CSU.st3Auto, CSU.st3Manual);
  RUN_STATUS_UNITS.forEach((u) => add(u.devID, u.sensor, ...Object.values(u.card ?? {}), ...Object.values(u.parameters ?? {})));
  add(CSU_MONITOR.devID, CSU_MONITOR.trip, CSU_MONITOR.auto, CSU_MONITOR.manual);
  add(CSU_MONITOR.btu.devID, CSU_MONITOR.btu.flow, CSU_MONITOR.btu.temp1, CSU_MONITOR.btu.temp2);
  UPS_UNITS.forEach((u) => add(u.devID, UPS_STATUS_SENSOR));
  return pairs;
}

interface Bucket {
  startTime: number;
  endTime: number;
  /** One value per config key; null where IOsense answered "N/A". */
  values: Map<string, number | null>;
}

const showTime = (epochMs: number) => new Date(epochMs + SITE_UTC_OFFSET_MS).toISOString().slice(0, 19);

/**
 * Consumption per time bucket (calendar month or day at the site) between two
 * instants, in epoch milliseconds. The first and last bucket are cut to the
 * requested range, so no day outside it is counted and none inside is left out.
 */
async function consumptionBuckets(
  token: string,
  times: Period,
  frame: "month" | "day",
  config: WidgetConfig[],
): Promise<Bucket[]> {
  const widget: WidgetData = await getWidgetData(token, {
    startTime: times.startTime,
    endTime: times.endTime,
    timezone: SITE_TIMEZONE,
    timeBucket: frame === "day" ? ["year", "month", "day"] : ["year", "month"],
    timeFrame: frame,
    type: "combinedBarLineChartV2",
    cycleTime: "00:00",
    config,
  });
  const buckets = Object.entries(widget.data[frame] ?? {})
    .map(([key, points]): Bucket => {
      const [startTime, endTime] = key.split("-").map(Number);
      const values = new Map<string, number | null>();
      for (const point of points) {
        const value = typeof point.data === "number" ? point.data : Number(point.data);
        values.set(point.key, Number.isFinite(value) ? value : null);
      }
      return { startTime, endTime, values };
    })
    .sort((a, b) => a.startTime - b.startTime);
  if (buckets.length) {
    console.info(
      `[dashboard] ${config[0].type} ${config[0].operator} per ${frame}: asked ${showTime(times.startTime)} → ${showTime(times.endTime)},` +
        ` got ${buckets.length} bucket(s) ${showTime(buckets[0].startTime)} → ${showTime(buckets[buckets.length - 1].endTime)}`,
    );
  }
  return buckets;
}

interface MeterSensor {
  devID: string;
  sensor: string;
}
const meterKey = (m: MeterSensor) => `${m.devID}/${m.sensor}`;

/**
 * Consumption per meter sensor ("devID/sensor") over the period.
 * Read per calendar month (last − first reading of the month, which also covers
 * days a meter did not report). IOsense has no monthly value for a month in
 * which a meter only started reporting part-way, so those months are read again
 * per day and the days are added up.
 */
export async function periodConsumption(token: string, times: Period, meters: MeterSensor[]): Promise<Map<string, number>> {
  const configOf = (m: MeterSensor): WidgetConfig => ({
    type: "device",
    devID: m.devID,
    sensor: m.sensor,
    operator: "consumption",
    key: meterKey(m),
  });
  const months = await consumptionBuckets(token, times, "month", meters.map(configOf));

  const result = new Map<string, number>();
  // Month index → meters whose value for that month has to be rebuilt from days.
  const refill = new Map<number, typeof meters>();
  for (const meter of meters) {
    const values = months.map((bucket) => bucket.values.get(meterKey(meter)) ?? null);
    values.forEach((value) => {
      if (value !== null) result.set(meterKey(meter), (result.get(meterKey(meter)) ?? 0) + value);
    });
    const firstWithValue = values.findIndex((value) => value !== null);
    // No monthly value at all: only the last month can hold a part-month of data.
    // Otherwise: the month just before the first value, and any gap after it.
    const wanted =
      firstWithValue === -1
        ? [values.length - 1]
        : values.flatMap((value, i) => (value === null && i >= firstWithValue - 1 ? [i] : []));
    for (const i of wanted) {
      if (i >= 0) refill.set(i, [...(refill.get(i) ?? []), meter]);
    }
  }

  await Promise.all(
    [...refill].map(async ([i, list]) => {
      const month = months[i];
      const days = await consumptionBuckets(
        token,
        { startTime: month.startTime, endTime: month.endTime },
        "day",
        list.map(configOf),
      );
      for (const day of days) {
        for (const [key, value] of day.values) {
          if (value !== null) result.set(key, (result.get(key) ?? 0) + value);
        }
      }
    }),
  );
  return result;
}

type ClusterReading =
  /** Energy used: each month's consumption, added up. */
  | "consumption"
  /** Average: the months' means, each weighted by how much of the period it covers. */
  | "average";

/**
 * One figure for a whole cluster over a period, read per calendar month.
 * null when IOsense has nothing for the period: a cluster answers 0, not
 * "N/A", for a time before its devices existed, so 0 counts as "no value".
 */
export async function clusterValue(
  token: string,
  times: Period,
  clusterID: string,
  reading: ClusterReading,
  /**
   * What an answer of 0 means. Over long ranges 0 is how IOsense answers for a
   * time before the meters existed (no data); for a single recent day it is a
   * real figure (for example, the generator did not run).
   */
  zero: "noData" | "value" = "noData",
): Promise<number | null> {
  const months = await consumptionBuckets(token, times, "month", [
    {
      type: "cluster",
      clusterID,
      operator: reading === "consumption" ? "consumption" : "mean",
      // Energy adds up across the cluster's meters; power and temperature are the mean of its members.
      // ("avg" is not accepted by IOsense here: it answers "N/A". "mean" works.)
      clusterOperator: reading === "average" ? "mean" : "sum",
      key: "value",
    },
  ]);
  return monthsAsOne(months, reading, zero);
}

/**
 * The months' figures as one: energy added up, an average weighted by how much of the period each month covers.
 * null when no month has a figure.
 */
function monthsAsOne(months: Bucket[], reading: ClusterReading, zero: "noData" | "value"): number | null {
  let sum = 0;
  let weight = 0;
  let highest: number | null = null;
  for (const month of months) {
    // One series was asked for, so each month holds one point. It is not looked
    // up by key: IOsense can serve the running month from a short-lived cache,
    // and a cached point carries the key of whichever request filled the cache.
    const [value = null] = month.values.values();
    if (value === null || (value === 0 && zero === "noData")) continue;
    const length = month.endTime - month.startTime;
    sum += reading === "average" ? value * length : value;
    weight += length;
    highest = highest === null ? value : Math.max(highest, value);
  }
  if (highest === null) return null;
  return reading === "average" ? sum / weight : sum;
}

/**
 * The average of one device's sensor over a period, read per calendar month as a cluster's is: the figure of a
 * data card (a headline card of another floor) that is mapped to one sensor in place of a cluster.
 */
export async function sensorAverage(token: string, times: Period, devID: string, sensor: string, zero: "noData" | "value" = "noData"): Promise<number | null> {
  const months = await consumptionBuckets(token, times, "month", [{ type: "device", devID, sensor, operator: "mean", key: "value" }]);
  return monthsAsOne(months, "average", zero);
}

/**
 * Reads everything the dashboard shows from IOsense in fourteen parallel requests:
 * one for the latest values, one for the energy consumption of the picked
 * period (the current month when none is given). The latest values are always current.
 * A failed request leaves its boxes empty; an expired session is re-thrown.
 * With no token it returns the same layout with every value empty.
 */
export async function getDashboardData(
  token: string | null,
  requested?: Period,
  /** The floor's configuration for the user's organisation (floor5Store); left out, the built-in one. */
  config: Floor5Config = BUILT_IN,
): Promise<DashboardData> {
  const { CLIMATE_DEVICES, CLIMATE_SENSORS, LEAK_DEVICES, LEAK_SENSOR_OF, HYDROGEN, ENERGY_METERS, BTU_METERS, YOGA_LOCATIONS, VRV_UNITS, CSU, RUN_STATUS_UNITS, CSU_MONITOR, UPS_UNITS } = config;
  // The name an element had before EDIT LAYOUT renamed it: the pages find its place on the plan by it.
  const renamed = (group: Floor5Group, id: string, label: string): string | undefined => {
    const first = BUILT_IN_LISTS[group].find((item) => item.id === id)?.label;
    return first !== undefined && first !== label ? first : undefined;
  };
  const now = Date.now();
  const asked = requested ?? presetPeriod(DEFAULT_PRESET, now);
  const problem = periodProblem(asked, now);
  if (problem) throw new PeriodError(problem);
  // Nothing has been measured after "now".
  const period: Period = { startTime: asked.startTime, endTime: Math.min(asked.endTime, now) };
  // The comparison cards: each cluster's figure for the picked period and for the earlier one.
  const earlier = comparisonPeriod(period);
  // Signed out (token null): no requests, so every box is empty.
  const today = presetPeriod("today", now);
  const btuSensors = BTU_METERS.filter((m) => m.devID && m.sensor).map((m) => ({ devID: m.devID!, sensor: m.sensor }));
  const tableSensors = ENERGY_METERS.flatMap((m) => [
    { devID: m.devID, sensor: m.eb },
    { devID: m.devID, sensor: m.dg },
  ]).filter((pair) => pair.devID && pair.sensor);
  const yesterday = presetPeriod("yesterday", now);
  // The clusters of the signed-in user's own organisation (clusters.ts); a cluster it does not have gives no figure.
  // A cluster the organisation chose takes the place of the built-in one.
  const clusters = token ? { ...(await clusterIdsFor(token)), ...config.CLUSTER_IDS } : null;
  const clusterFigure = (id: string | null | undefined, ...rest: [Period, ClusterReading, ("noData" | "value")?]) =>
    token && id ? clusterValue(token, rest[0], id, rest[1], rest[2]) : Promise.resolve(null);
  const [latestResult, consumptionResult, tableResult, currentTotal, currentPeak, currentTemperature, previousTotal, previousPeak, previousTemperature, ebToday, ebYesterday, dgToday, dgYesterday] = await Promise.allSettled([
    token ? getLastDataPoints(token, latestValuePairs(config)) : Promise.resolve<LastDataPoint[]>([]),
    // The BTU boxes: cooling energy today (00:00 to now), whatever range is picked.
    token ? periodConsumption(token, today, btuSensors) : Promise.resolve(new Map<string, number>()),
    // The source table: grid (D30) and generator (D66) energy of each incomer today (00:00 to now).
    token ? periodConsumption(token, today, tableSensors) : Promise.resolve(new Map<string, number>()),
    ...[period, earlier.period].flatMap((times) => [
      clusterFigure(clusters?.total, times, "consumption"),
      clusterFigure(clusters?.peak, times, "average"),
      clusterFigure(clusters?.temperature, times, "average"),
    ]),
    // The "Today's EB / DG" boxes: today so far and the whole previous day, whatever range is picked.
    // The "Total" box of the energy card is the Total Consumption cluster today, the same read as Today's EB.
    ...[clusters?.total, clusters?.dg].flatMap((clusterID) =>
      [today, yesterday].map((times) => clusterFigure(clusterID, times, "consumption", "value")),
    ),
  ]);
  const clusterResults = [currentTotal, currentPeak, currentTemperature, previousTotal, previousPeak, previousTemperature, ebToday, ebYesterday, dgToday, dgYesterday];
  const settled = (result: PromiseSettledResult<number | null>) => (result.status === "fulfilled" ? result.value : null);
  for (const result of [latestResult, consumptionResult, tableResult, ...clusterResults]) {
    if (result.status === "rejected") {
      const reason = result.reason;
      if (reason instanceof IOsenseError && reason.isAuthError) throw reason;
      console.error("[dashboard] IOsense request failed:", (reason as Error)?.message);
    }
  }
  if (latestResult.status === "rejected" && consumptionResult.status === "rejected") {
    throw latestResult.reason;
  }

  const latest = new Map<string, LastDataPoint>();
  if (latestResult.status === "fulfilled") {
    latestResult.value.forEach((p) => latest.set(`${p.devID}/${p.sensor}`, p));
  }
  const consumption =
    consumptionResult.status === "fulfilled" ? consumptionResult.value : new Map<string, number>();

  const read = (devID: string, sensor: string): Reading => {
    const point = latest.get(`${devID}/${sensor}`);
    if (!point) return EMPTY;
    const time = point.time && point.time !== "N/A" ? point.time : null;
    const value = typeof point.value === "number" && Number.isFinite(point.value) ? point.value : null;
    return { value, unit: point.unit ?? "", time };
  };
  const table = tableResult.status === "fulfilled" ? tableResult.value : new Map<string, number>();
  const tableAnswered = token !== null && tableResult.status === "fulfilled";
  const used = (devID: string, sensor: string): number | null => consumption.get(`${devID}/${sensor}`) ?? null;

  // Floor plan callouts
  const callouts = {} as Record<CalloutId, CalloutData>;
  for (const [id, devID] of Object.entries(CLIMATE_DEVICES) as [CalloutId, string][]) {
    callouts[id] = { temperature: read(devID, CLIMATE_SENSORS[id]!.temperature), humidity: read(devID, CLIMATE_SENSORS[id]!.humidity) };
  }
  // The room can be taken off the plan in EDIT FLOOR LAYOUT.
  if (callouts.batteryRoom) callouts.batteryRoom.hydrogen = read(HYDROGEN.devID, HYDROGEN.sensor);
  for (const [id, devID] of Object.entries(LEAK_DEVICES) as [CalloutId, string][]) {
    callouts[id] = { leakZones: [read(devID, LEAK_SENSOR_OF[id]!).value] };
  }

  // Energy
  // Source table: today, whatever range is picked.
  const energyRows = ENERGY_METERS.map((m) => ({
    label: m.label,
    devID: m.devID,
    ebKwh: table.get(`${m.devID}/${m.eb}`) ?? null,
    // A meter with no generator reading today shows 0, once IOsense has answered.
    dgKwh: table.get(`${m.devID}/${m.dg}`) ?? (tableAnswered ? 0 : null),
  }));
  const ebKwh = sum(energyRows.map((r) => r.ebKwh));
  const dgKwh = sum(energyRows.map((r) => r.dgKwh));
  const demandKw = sum(ENERGY_METERS.map((m) => read(m.devID, m.power).value));

  // HVAC (BTU meters)
  const btuMeters = BTU_METERS.map((m) => ({
    label: m.label,
    // No device yet: the placeholder figure from config (dummy data), only when signed in.
    value: m.devID ? used(m.devID, m.sensor) : token ? (m.placeholderKwh ?? null) : null,
    unit: "kWh",
  }));

  // VRV indoor units
  const vrv = VRV_UNITS.map((u) => ({
    label: u.label,
    roomTemperature: read(u.devID, u.room).value,
    setPoint: read(u.devID, u.setPoint).value,
    errorCode: read(u.devID, u.error).value,
    power: read(u.devID, u.power).value,
    title: u.title,
    devID: u.devID,
    faultRule: u.faultRule,
    temperatureLabel: u.temperatureLabel,
    automation: u.automation === true,
    ...(renamed("vrv", u.id, u.label) ? { origin: renamed("vrv", u.id, u.label) } : {}),
  }));

  // Yoga air purifiers
  // A location with mapped purifiers is counted from their latest readings; one without
  // shows its fixed placeholder counts (dummy data). Signed out, both stay empty.
  const yoga = YOGA_LOCATIONS.map((location) => {
    const empty = { label: location.label, ...(renamed("yoga", location.id, location.label) ? { origin: renamed("yoga", location.id, location.label) } : {}), devID: location.devID, total: null, on: null, off: null, missing: 0, purifiers: [], lastReading: null, stale: false };
    if (!token) return empty;
    if (location.purifiers) {
      const readings = location.purifiers.map((p) => ({ ...p, reading: read(location.devID, p.sensor) }));
      // Real time only: a reading older than the limit says nothing about now, so it is dropped (N/A).
      const purifiers = readings.map(({ name, sensor, reading }) => {
        const live = reading.time !== null && now - Date.parse(reading.time) <= YOGA_REALTIME_MS;
        const value = live ? reading.value : null;
        return { name, sensor, value, unit: reading.unit, status: purifierStatus(value, YOGA_ON_ABOVE) };
      });
      // The newest of the readings: when even that one is old, the device has stopped reporting.
      const times = readings.map((r) => r.reading.time).filter((t): t is string => t !== null);
      const lastReading = times.length ? times.reduce((a, b) => (Date.parse(a) > Date.parse(b) ? a : b)) : null;
      return {
        ...empty,
        // Counted from the very readings listed, so the list and the counts cannot disagree.
        ...yogaCounts(purifiers.map((p) => p.value), YOGA_ON_ABOVE),
        purifiers,
        lastReading,
        stale: lastReading !== null && now - Date.parse(lastReading) > YOGA_REALTIME_MS,
      };
    }
    return { ...empty, ...location.placeholder };
  });



  // AHU / CSU
  const csu = (sensor: string) => read(CSU.devID, sensor).value;
  const mode = (auto: number | null, manual: number | null): StatusItem["state"] =>
    auto === 1 ? "Auto" : manual === 1 ? "Manual" : auto === null && manual === null ? null : "Off";
  const ownMode = (m: "AUTO" | "MANUAL" | null): StatusItem["state"] => (m === "AUTO" ? "Auto" : m === "MANUAL" ? "Manual" : null);
  const csuState: StatusItem =
    csu(CSU.trip) === 1
      ? { label: "Cafeteria Csu", state: "Trip", tone: "bad" }
      : csu(CSU.on) === 1
        ? { label: "Cafeteria Csu", state: "On", tone: "good" }
        : csu(CSU.off) === 1 || csu(CSU.on) === 0
          ? { label: "Cafeteria Csu", state: "Off", tone: "neutral" }
          : { label: "Cafeteria Csu", state: null, tone: "neutral" };
  // One box for each unit, in the order of the units. A unit that was added shows its own control mode.
  const ahuCsu: StatusItem[] = RUN_STATUS_UNITS.map((u): StatusItem => {
    const { label, kind } = u.status;
    const origin = renamed("ahuCsu", u.id, label);
    const box: StatusItem =
      kind === "st1"
        ? { label, state: mode(csu(CSU.st1Auto), csu(CSU.st1Manual)), tone: "neutral" }
        : kind === "st3"
          ? { label, state: mode(csu(CSU.st3Auto), csu(CSU.st3Manual)), tone: "neutral" }
          : kind === "csu"
            ? { ...csuState, label }
            : { label, state: ownMode(u.card?.mode ? controlMode(read(u.devID, u.card.mode).value) : null), tone: "neutral" };
    return origin ? { ...box, origin } : box;
  });

  // Run status of AHU ST-1, AHU ST-3 and the CSU: each from its own sensor, 1 ON and 0 OFF.
  const runStatus = RUN_STATUS_UNITS.map((u) => {
    const reading = read(u.devID, u.sensor);
    const { card: sensors, parameters: mapped, status: box } = u;
    const unit = { label: u.label, devID: u.devID, sensor: u.sensor };
    const item: RunStatusItem = { ...unit, value: reading.value, status: runState(reading.value), time: reading.time };
    if (sensors) {
      const returnAirC = read(u.devID, sensors.returnAir).value;
      const supplyAirC = read(u.devID, sensors.supplyAir).value;
      item.card = { mode: controlMode(read(u.devID, sensors.mode).value), returnAirC, supplyAirC, deltaT: deltaT(returnAirC, supplyAirC), sensors };
    }
    if (mapped) {
      // Each parameter from its own sensor; what the reading means is decided where it is shown.
      item.parameters = Object.fromEntries(
        Object.entries(mapped).map(([key, sensor]) => [key, { sensor, value: read(u.devID, sensor).value }]),
      ) as NonNullable<RunStatusItem["parameters"]>;
    }
    if (box.kind === "csu") {
      // The CSU's pop-up: every value from its own sensor, in the same one request. Nothing is written to a device.
      const { devID, btu } = CSU_MONITOR;
      const one = (dev: string, sensor: string) => {
        const r = read(dev, sensor);
        return { sensor, value: r.value, unit: r.unit };
      };
      const trip = one(devID, CSU_MONITOR.trip);
      const auto = one(devID, CSU_MONITOR.auto);
      const manual = one(devID, CSU_MONITOR.manual);
      const temp1 = one(btu.devID, btu.temp1);
      const temp2 = one(btu.devID, btu.temp2);
      item.csu = {
        devID,
        trip: { ...trip, state: tripState(trip.value) },
        auto,
        manual,
        mode: csuMode(auto.value, manual.value),
        btu: { devID: btu.devID, flow: one(btu.devID, btu.flow), temp1, temp2, deltaT: deltaT(temp2.value, temp1.value), time: read(btu.devID, btu.temp1).time },
      };
    }
    return item;
  });

  // UPS: ON or OFF from each unit's own Network Strength reading
  const ups: RunStatusItem[] = UPS_UNITS.map((u) => {
    const reading = read(u.devID, UPS_STATUS_SENSOR);
    return { label: u.label, devID: u.devID, sensor: UPS_STATUS_SENSOR, value: reading.value, status: token ? upsState(reading.value) : null, time: reading.time };
  });

  return {
    generatedAt: new Date(now).toISOString(),
    period,
    comparison: {
      currentKwh: settled(currentTotal),
      previousKwh: settled(previousTotal),
      peakKw: { current: settled(currentPeak), previous: settled(previousPeak) },
      temperatureC: { current: settled(currentTemperature), previous: settled(previousTemperature) },
      previousPeriod: earlier.period,
      previousLabel: earlier.label,
    },
    kpis: {
      totalConsumptionKwh: settled(currentTotal),
      demandKw,
      averageTemperature: mean(ZONE_IDS.map((id) => callouts[id]?.temperature?.value ?? null)),
    },
    callouts,
    energy: {
      totalKwh: settled(ebToday),
      today: {
        ebKwh: { current: settled(ebToday), previous: settled(ebYesterday) },
        dgKwh: { current: settled(dgToday), previous: settled(dgYesterday) },
      },
      ebKwh,
      dgKwh,
      rows: energyRows,
    },
    hvac: { totalKwh: sum(btuMeters.map((m) => m.value)), meters: btuMeters },
    vrv,
    yoga,
    ahuCsu,
    runStatus,
    ups,
    ...(config.PLAN
      ? {
          zoneDetails: Object.fromEntries([...Object.keys(CLIMATE_DEVICES), ...Object.keys(LEAK_DEVICES)].map((id) => [id, zoneDetailOf(config, id as CalloutId)])),
          plan: {
            image: config.PLAN.image,
            zones: config.PLAN.zones?.map((z) => ({ ...z, mapped: !!((CLIMATE_DEVICES as Record<string, string>)[z.id] || (LEAK_DEVICES as Record<string, string>)[z.id]) })) ?? null,
          },
        }
      : {}),
  };
}
