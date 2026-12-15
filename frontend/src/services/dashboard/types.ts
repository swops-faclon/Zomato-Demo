import type { CsuMonitor } from "./csu";
import type { AhuParameter } from "./ahu";
import type { Floor5Zone } from "./floor5Plan";
import type { ZoneDetailConfig } from "./config";
// Shapes shared by the server (which builds them from IOsense) and the browser.

export interface Reading {
  /** null when the sensor has no value. */
  value: number | null;
  unit: string;
  /** ISO time of the reading, or null when the sensor never reported. */
  time: string | null;
  /** The element is in Image mode (an added floor's EDIT): the address of the image it shows in place of the value; null: none now. */
  image?: string | null;
}

export type CalloutId =
  | "zoneA" | "zoneB" | "zoneC" | "zoneD" | "zoneE" | "zoneF"
  | "serverRoom" | "upsRoom" | "batteryRoom" | "serverWld" | "upsWld";

export interface CalloutData {
  temperature?: Reading;
  humidity?: Reading;
  hydrogen?: Reading;
  /** Raw status code of each water-leak zone, as reported by the device. */
  /** One entry: the detector's D0 value. */
  leakZones?: (number | null)[];
}

export interface EnergyRow {
  label: string;
  /** The incomer's energy meter; its pop-up reads the trend of this device. */
  devID: string;
  ebKwh: number | null;
  /** Generator energy (sensor D66). */
  dgKwh: number | null;
  /** Image mode, as Reading.image. */
  ebImage?: string | null;
  dgImage?: string | null;
}

export interface NamedValue {
  label: string;
  value: number | null;
  unit: string;
  /** Image mode, as Reading.image. */
  image?: string | null;
}

export interface VrvUnit {
  label: string;
  /** The built-in name of a unit that EDIT LAYOUT renamed; absent otherwise. */
  origin?: string;
  roomTemperature: number | null;
  /** Image mode of the room temperature, as Reading.image. */
  image?: string | null;
  setPoint: number | null;
  /** Unit error code; 0 means no error. */
  errorCode: number | null;
  /** On/off reading: 1 on, 0 off. */
  power: number | null;
  /** Name at the top of the unit's pop-up, and the device behind it. */
  title: string;
  devID: string;
  /** How the error code is read; see VRV_UNITS. */
  faultRule: "nonZero" | "zeroOne";
  temperatureLabel: string;
  automation: boolean;
}

export interface YogaLocation {
  label: string;
  /** The built-in name of a location that EDIT LAYOUT renamed; absent otherwise. */
  origin?: string;
  /** Number of devices at the location, and how many are on and off; null when signed out. */
  total: number | null;
  on: number | null;
  off: number | null;
  /** Purifiers with no usable reading; above 0 the ON and OFF counts are withheld. */
  missing: number;
  /** Each purifier: its latest reading and whether that makes it on or off (null: no reading in the last 5 minutes). */
  purifiers: YogaPurifier[];
  /** The device the purifiers are read from. */
  devID: string;
  /** ISO time of the newest reading among the purifiers; null when there is none. */
  lastReading: string | null;
  /** True when that newest reading is older than the real-time limit (5 minutes). */
  stale: boolean;
}

export interface YogaPurifier {
  name: string;
  sensor: string;
  value: number | null;
  unit: string;
  status: "on" | "off" | null;
}

export interface StatusItem {
  label: string;
  /** The built-in name of a box that EDIT LAYOUT renamed; absent otherwise. */
  origin?: string;
  /** Short state text, or null when it is not known. */
  state: string | null;
  tone: "good" | "warn" | "bad" | "neutral";
}

/** One equipment's run status: its own sensor's latest reading and what that reading means. */
export interface RunStatusItem {
  label: string;
  devID: string;
  sensor: string;
  /** The reading as IOsense gave it; null when there is none. */
  value: number | null;
  /** ON for 1, OFF for 0, null for anything else (a UPS: ON for 1 or more, else OFF). */
  status: "on" | "off" | null;
  /** ISO time of the reading; null when there is none. */
  time: string | null;
  /** The readings of the unit's pop-up card; absent for a unit whose card sensors are not mapped. */
  card?: {
    /** AUTO for 1, MANUAL for 0, null for anything else. */
    mode: "AUTO" | "MANUAL" | null;
    returnAirC: number | null;
    supplyAirC: number | null;
    /** Return air minus supply air; null unless both are read. */
    deltaT: number | null;
    sensors: { mode: string; returnAir: string; supplyAir: string };
  };  /** The latest readings of the pop-up's parameter list, each with its sensor; absent while not mapped. */
  parameters?: Record<AhuParameter, { sensor: string; value: number | null }>;
  /** Only the CSU: trip, control mode, flow rate and BTU temperatures of its pop-up. */
  csu?: CsuMonitor;
}

export interface DashboardData {
  generatedAt: string;
  /** The range the consumption figures cover (site dates, inclusive). */
  period: { startTime: number; endTime: number };
  /** Total consumption of the floor's cluster: the picked period against an earlier one. */
  comparison: {
    currentKwh: number | null;
    previousKwh: number | null;
    /** Highest demand of the floor's power cluster in each period, kW. */
    peakKw: { current: number | null; previous: number | null };
    /** Average of the floor's temperature cluster over each period, °C. */
    temperatureC: { current: number | null; previous: number | null };
    /** The earlier period the picked one is compared with. */
    previousPeriod: { startTime: number; endTime: number };
    /** Name of the earlier period, e.g. "Last Month". */
    previousLabel: string;
  };
  kpis: {
    totalConsumptionKwh: number | null;
    demandKw: number | null;
    averageTemperature: number | null;
  };
  callouts: Record<CalloutId, CalloutData>;
  energy: {
    /** Total Consumption cluster, today (00:00 to now); does not follow the time picker. */
    totalKwh: number | null;
    /**
     * The "Today's EB" and "Today's DG" boxes: each cluster's consumption today
     * (midnight to now) and over the whole previous day. They do not follow the time picker.
     */
    today: {
      ebKwh: { current: number | null; previous: number | null; image?: string | null };
      dgKwh: { current: number | null; previous: number | null; image?: string | null };
    };
    ebKwh: number | null;
    dgKwh: number | null;
    rows: EnergyRow[];
  };
  hvac: { totalKwh: number | null; meters: NamedValue[] };
  vrv: VrvUnit[];
  yoga: YogaLocation[];
  ahuCsu: StatusItem[];
  /** ON / OFF of AHU ST-1, AHU ST-3 and the CSU, each from its own run-status sensor. */
  runStatus: RunStatusItem[];
  /** ON / OFF of each UPS from its Network Strength reading (1 or more is ON); status is null when signed out. */
  ups: RunStatusItem[];
  /**
   * The organisation's own floor plan (EDIT FLOOR LAYOUT); absent while it has the built-in one.
   * `zones` null: the built-in zones (only the picture is its own). `mapped`: the zone reads a device.
   */
  plan?: { zones: (Floor5Zone & { mapped: boolean })[] | null; image: string | null };
  /**
   * The pop-up of each zone (its name, device and sensors) as the organisation's saved changes
   * make it; absent while nothing is saved (the built-in ones are used).
   */
  zoneDetails?: Record<string, ZoneDetailConfig>;
}
