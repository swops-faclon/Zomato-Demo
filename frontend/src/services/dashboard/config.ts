import type { CalloutId } from "./types";
import type { AhuParameterSensors } from "./ahu";

/**
 * Which IOsense device and sensor feeds each box of the dashboard.
 * Site: Gurgaon, 5th floor. Device ids were read from the live account
 * (findUserDevices); see iosense.md for how each one was chosen.
 */

/** Temperature / humidity devices: sensors TEMP and HMD. */
export const CLIMATE_DEVICES: Partial<Record<CalloutId, string>> = {
  zoneB: "BMSINT_PP1",
  zoneC: "BMSINT_PP2",
  zoneD: "BMSINT_PP3",
  zoneE: "BMSINT_PP4",
  zoneF: "BMSINT_PP5",
  zoneA: "BMSINT_PP6",
  serverRoom: "BMSINT_PP7",
  upsRoom: "BMSINT_PP8",
  batteryRoom: "BMSINT_PP9",
};

/** The six open-office zones used for the "Average Temperature" tile. */
export const ZONE_IDS: CalloutId[] = ["zoneA", "zoneB", "zoneC", "zoneD", "zoneE", "zoneF"];

/** Water-leak detectors: only D0 is used; its value is the status (1 Healthy, 2 Isolate, 3 Disable, 4 Alarm). */
export const LEAK_DEVICES: Partial<Record<CalloutId, string>> = {
  serverWld: "BMSINT_PP10",
  upsWld: "BMSINT_PP11",
};
export const LEAK_SENSORS = ["D0"];

/** Hydrogen sensor in the battery room: gas concentration. */
export const HYDROGEN = { devID: "BMSINT_PP12_N", sensor: "D0" };

/** Incomer energy meters. D30 = grid (EB) energy, D66 = generator (DG) energy, both kWh; D1 = active power (kW). */
export const ENERGY_METERS = [
  { label: "HVAC Panel S-1 (Incomer No.1)", devID: "ZMGBMS_T1" },
  { label: "HVAC Panel S-2 (Incomer No.2)", devID: "ZMGBMS_T2" },
  { label: "SDB-03 S-1 (Incomer No.1)", devID: "ZMGBMS_T3" },
  { label: "SDB-03 S-2 (Incomer No.2)", devID: "ZMGBMS_T4" },
  { label: "UPS Input Panel S-1 (Incomer1)", devID: "ZMGBMS_T8" },
  { label: "UPS Input Panel S-2 (Incomer2)", devID: "ZMGBMS_T9" },
];
export const ENERGY_SENSOR = "D30";
export const DG_ENERGY_SENSOR = "D66";
export const POWER_SENSOR = "D1";

/**
 * BTU meters. D6 = cooling energy (kWh, cumulative). The floor has one BTU
 * meter in IOsense, shown in the BTU 3 box.
 *
 * DUMMY DATA: BTU 1 and BTU 2 have no device in IOsense yet, so they show a
 * fixed placeholder figure (placeholderKwh), asked for by the dashboard owner
 * on 2026-12-04. It is not a measurement. When a meter is installed, set its
 * devID and remove placeholderKwh.
 */
export const BTU_METERS: { label: string; devID: string | null; placeholderKwh?: number }[] = [
  { label: "BTU 1", devID: null, placeholderKwh: 18.5 },
  { label: "BTU 2", devID: null, placeholderKwh: 22.3 },
  { label: "BTU 3", devID: "BMSINT_PP29" },
];
export const BTU_ENERGY_SENSOR = "D6";

/**
 * VRV indoor units. Each opens its own pop-up: on/off (`power`, 1 or 0), room
 * temperature (`room`) and Normal / Malfunction (`error`).
 *
 * `faultRule` says how the error reading is taken:
 *  - "nonZero": 0 Normal, any other number Malfunction (Server Room Unit 1).
 *  - "zeroOne": 0 Normal, 1 Malfunction, anything else Unknown (the units added 2026-12-04).
 *
 * ZMGBMS_Y5 carries four units in the order UPS 1, Battery 1, UPS 2, Battery 2:
 * commands D0 / D4 / D8 / D12 and reading blocks from D16 / D24 / D32 / D40.
 * Meeting Room-13 is the second unit of ZMGBMS_AE6 (the first is on the 6th floor).
 */
export interface VrvUnitConfig {
  /** Name on the card's tile. */
  label: string;
  /** Name at the top of the pop-up. */
  title: string;
  devID: string;
  power: string;
  room: string;
  setPoint: string;
  error: string;
  faultRule: "nonZero" | "zeroOne";
  /** Name of the temperature card in the pop-up. */
  temperatureLabel: string;
  /** Whether the pop-up carries the demonstration Automation widget. */
  automation?: boolean;
}
export const VRV_UNITS: VrvUnitConfig[] = [
  { label: "Server Room Unit 1", title: "Server Room Unit 1", devID: "ZMGBMS_Y1", power: "D0", room: "D12", setPoint: "D10", error: "D11", faultRule: "nonZero", temperatureLabel: "Temperature", automation: true },
  { label: "Server Room Unit 2", title: "Server Room – Unit 2", devID: "ZMGBMS_Y1", power: "D4", room: "D20", setPoint: "D18", error: "D19", faultRule: "zeroOne", temperatureLabel: "Room Temperature", automation: true },
  { label: "UPS Room Unit 1", title: "UPS Room – Unit 1", devID: "ZMGBMS_Y5", power: "D0", room: "D20", setPoint: "D18", error: "D19", faultRule: "zeroOne", temperatureLabel: "Room Temperature", automation: true },
  { label: "UPS Room Unit 2", title: "UPS Room – Unit 2", devID: "ZMGBMS_Y5", power: "D8", room: "D36", setPoint: "D34", error: "D35", faultRule: "zeroOne", temperatureLabel: "Room Temperature", automation: true },
  { label: "Battery Room Unit 1", title: "Battery Room – Unit 1", devID: "ZMGBMS_Y5", power: "D4", room: "D28", setPoint: "D26", error: "D27", faultRule: "zeroOne", temperatureLabel: "Room Temperature", automation: true },
  { label: "Battery Room Unit 2", title: "Battery Room – Unit 2", devID: "ZMGBMS_Y5", power: "D12", room: "D44", setPoint: "D42", error: "D43", faultRule: "zeroOne", temperatureLabel: "Room Temperature", automation: true },
  // Asked for as "Battery Room – Unit 1 (ZMGBMS_AE6)" with temperature D19 and status D20; in IOsense
  // D19 is ERROR and D20 is ROOM TEMPERATURE of Meeting Room-13, so it is kept under that name (user's choice).
  { label: "Meeting Room-13", title: "Meeting Room-13", devID: "ZMGBMS_AE6", power: "D4", room: "D20", setPoint: "D18", error: "D19", faultRule: "zeroOne", temperatureLabel: "Room Temperature", automation: true },
];

/**
 * Yoga air-purifier locations: how many purifiers there are, and how many are on and off.
 *
 * Each purifier's RMS current (mA) is read from the location's device, and a
 * purifier counts as ON above `YOGA_ON_ABOVE`, OFF at or below it.
 *  - Devices BMSINT_PP41 (ST1) and BMSINT_PP42 (ST3) are the dashboard owner's
 *    choice (2026-12-05); both report live. ZMGBMS_R41 / ZMGBMS_R42 were used
 *    before and had stopped reporting.
 *  - Purifier-4 was asked for on D5, which IOsense names "Yoga Device-3 Power";
 *    the current of Device-4 is D6, in line with the other five, so D6 is used
 *    (owner's choice).
 */
export interface YogaLocationConfig {
  label: string;
  devID: string;
  /** The purifiers whose latest reading decides ON or OFF. */
  purifiers?: { name: string; sensor: string }[];
  /** Fixed counts shown while no sensors are mapped. */
  placeholder?: { total: number; on: number; off: number };
}
export const YOGA_ON_ABOVE = 60;
/** A purifier reading older than this is not real time: it is shown as N/A, not as ON or OFF. */
export const YOGA_REALTIME_MS = 5 * 60 * 1000;
export const YOGA_LOCATIONS: YogaLocationConfig[] = [
  {
    label: "ST1 Location",
    devID: "BMSINT_PP41",
    purifiers: [
      { name: "5th Floor ST-1 AHU Yoga Air Purifier-1", sensor: "D0" },
      { name: "5th Floor ST-1 AHU Yoga Air Purifier-2", sensor: "D2" },
      { name: "5th Floor ST-1 AHU Yoga Air Purifier-3", sensor: "D4" },
      { name: "5th Floor ST-1 AHU Yoga Air Purifier-4", sensor: "D6" },
      { name: "5th Floor ST-1 AHU Yoga Air Purifier-5", sensor: "D8" },
      { name: "5th Floor ST-1 AHU Yoga Air Purifier-6", sensor: "D10" },
    ],
  },
  {
    label: "ST3 Location",
    devID: "BMSINT_PP42",
    purifiers: [
      { name: "5th Floor ST-3 AHU Yoga Air Purifier-1", sensor: "D0" },
      { name: "5th Floor ST-3 AHU Yoga Air Purifier-2", sensor: "D2" },
      { name: "5th Floor ST-3 AHU Yoga Air Purifier-3", sensor: "D4" },
      { name: "5th Floor ST-3 AHU Yoga Air Purifier-4", sensor: "D6" },
      { name: "5th Floor ST-3 AHU Yoga Air Purifier-5", sensor: "D8" },
      { name: "5th Floor ST-3 AHU Yoga Air Purifier-6", sensor: "D10" },
    ],
  },
];

/**
 * CSU panel of the floor. D2 on, D3 off, D4 trip; D5/D6 = ST1 auto/manual,
 * D7/D8 = ST3 auto/manual.
 */
export const CSU = {
  devID: "BMSINT_PP40",
  on: "D2",
  off: "D3",
  trip: "D4",
  st1Auto: "D5",
  st1Manual: "D6",
  st3Auto: "D7",
  st3Manual: "D8",
};

/**
 * The CSU pop-up, as given by the dashboard owner (2026-12-05). Read only: the
 * app never writes to these devices. Run status and equipment feedback are the
 * CSU's run-status sensor (D9 of the same panel, in RUN_STATUS_UNITS).
 * Trip: 1 = trip. Mode: D7 = 1 auto, D8 = 1 manual. BTU meter: flow rate and
 * two temperatures; Delta T = temperature 2 minus temperature 1.
 */
export const CSU_MONITOR = {
  devID: "BMSINT_PP40",
  trip: "D4",
  auto: "D7",
  manual: "D8",
  btu: { devID: "BMSINT_PP29", flow: "D1", temp1: "D4", temp2: "D5" },
};

/**
 * How the AHU pop-ups judge a reading against its set point. Defaults chosen
 * with the layout (2026-12-05), not given by the owner: return air within
 * this many °C of its set point is good, further away is a warning; indoor
 * CO2 at or under its set point is good, over it is a warning.
 */
export const AHU_LIMITS = { returnBandC: 1 };

export interface RunStatusUnit {
  label: string;
  devID: string;
  /** Run status: 1 on, 0 off. */
  sensor: string;
  /** The sensors of the unit's pop-up card, on the same device; absent while they are not mapped. */
  card?: { mode: string; returnAir: string; supplyAir: string };
  /** The sensors of the pop-up's parameter list, on the same device; absent while they are not mapped. */
  parameters?: AhuParameterSensors;
}

/**
 * Run status of the two AHUs and the CSU, as given by the dashboard owner
 * (2026-12-05): the sensor reads 1 when the equipment is on and 0 when it is off.
 * In the order of the AHU / CSU Status card's boxes: AHU(ST1), AHU(ST3), Cafeteria Csu.
 */
export const RUN_STATUS_UNITS: RunStatusUnit[] = [
  {
    // AHU 1 (ST-01) is the third block of the AHU device: D32 to D44 (corrected by the owner, 2026-12-05).
    // Run status D39 also turns the fan of its pop-up; control mode D40 is 0 manual, 1 auto;
    // Delta T is return air (D32) minus supply air (D33), the two lines of its chart.
    label: "AHU ST-1",
    devID: "ZMGBMS_AC1",
    sensor: "D39",
    card: { mode: "D40", returnAir: "D32", supplyAir: "D33" },
    // The parameter list: filter 0 clean / 1 dirty, damper 0 close / 1 open.
    parameters: {
      co2: "D34",
      chilledWater: "D35",
      freshAirDamper: "D36",
      returnSetpoint: "D37",
      co2Setpoint: "D38",
      filter1: "D41",
      filter2: "D42",
      damper1: "D43",
      damper2: "D44",
    },
  },
  {
    // AHU 2 (ST-03) is the fourth block of the AHU device: D48 to D60 (given by the owner, 2026-12-05). Same rules as AHU 1.
    label: "AHU ST-3",
    devID: "ZMGBMS_AC1",
    sensor: "D55",
    card: { mode: "D56", returnAir: "D48", supplyAir: "D49" },
    parameters: {
      co2: "D50",
      chilledWater: "D51",
      freshAirDamper: "D52",
      returnSetpoint: "D53",
      co2Setpoint: "D54",
      filter1: "D57",
      filter2: "D58",
      damper1: "D59",
      damper2: "D60",
    },
  },
  // The CSU's other readings are in CSU_MONITOR.
  { label: "CSU", devID: "BMSINT_PP40", sensor: "D9" },
];

/**
 * UPS units. Each card shows ON or OFF from the unit's own "Network Strength"
 * sensor (RSSI): a reading of 1 or more is ON, anything else is OFF.
 */
export const UPS_UNITS = [
  { id: "ups-1", label: "UPS-1 (60KVA)", devID: "ZMGBMS_Z1", monitoring: true },
  { id: "ups-2", label: "UPS-2 (20KVA)", devID: "ZMGBMS_Z2", monitoring: false },
  { id: "ups-3", label: "UPS-3 (20KVA)", devID: "ZMGBMS_Z3", monitoring: false },
  { id: "ups-4", label: "UPS-4 (30KVA)", devID: "ZMGBMS_Z4", monitoring: false },
];
export const UPS_STATUS_SENSOR = "RSSI";

/**
 * Sensors of a UPS's own page (/ups/<id>), the same on all four devices unless
 * noted. Names are IOsense's. A unit marked `monitoring` (UPS-1) has the
 * electrical monitoring layout: alarms, gauges and line charts. Its alarm
 * sensors have no name and no data on the other three devices.
 */
export const UPS_PAGE = {
  /** One row per quantity, one sensor per phase in the order R, Y, B. */
  phases: [
    { key: "inputVoltage", group: "Input", label: "Voltage", unit: "V", decimals: 1, sensors: ["D0", "D1", "D2"] },
    { key: "inputCurrent", group: "Input", label: "Current", unit: "A", decimals: 1, sensors: ["D12", "D13", "D14"] },
    { key: "inputPf", group: "Input", label: "Power Factor", unit: "", decimals: 2, sensors: ["D52", "D53", "D54"] },
    { key: "outputVoltage", group: "Output", label: "Voltage", unit: "V", decimals: 1, sensors: ["D4", "D5", "D6"] },
    { key: "outputCurrent", group: "Output", label: "Current", unit: "A", decimals: 1, sensors: ["D16", "D17", "D18"] },
    { key: "outputPower", group: "Output", label: "Power", unit: "kW", decimals: 1, sensors: ["D40", "D41", "D42"] },
    { key: "outputLoad", group: "Output", label: "Load", unit: "%", decimals: 1, sensors: ["D56", "D57", "D58"] },
    { key: "bypassVoltage", group: "Bypass", label: "Voltage", unit: "V", decimals: 1, sensors: ["D8", "D9", "D10"] },
  ],
  frequency: { input: "D20", output: "D21", bypass: "D22" },
  battery: { positive: "D24", negative: "D25" },
  /** D60 on a unit without the monitoring layout: "UPS running status", shown as the number IOsense gives. */
  mode: "D60",
  /** Alarm Status of the monitoring layout, in the order shown. 1 = alarm (red), 0 = normal (green), anything else = unknown (grey). */
  alarms: [
    { key: "inputPowerMode", label: "Input Power Mode", sensor: "D60" },
    { key: "inverterSupply", label: "Inverter Supply", sensor: "D61" },
    { key: "onBypass", label: "UPS On Bypass", sensor: "D62" },
    { key: "rectifierFault", label: "Rectifier Fault", sensor: "D63" },
    { key: "inverterFault", label: "Inverter Fault", sensor: "D64" },
    { key: "overload", label: "Over Load", sensor: "D65" },
    { key: "batteryLow", label: "Battery Low", sensor: "D66" },
    { key: "mainsFrequency", label: "Mains Frequency Abnormal", sensor: "D67" },
    { key: "mainsVoltage", label: "Mains Voltage Abnormal", sensor: "D68" },
    { key: "overTemperature", label: "Over Temperature", sensor: "D69" },
  ],
  /** Gauge sections of the monitoring layout: a row of UPS_PAGE.phases and the top of its scale, as in the user's reference layout (0–500 V, 0–500 A, 0–100 %). */
  gauges: [
    { key: "inputVoltage", title: "Input Voltage", max: 500 },
    { key: "inputCurrent", title: "Input Current", max: 500 },
    { key: "outputVoltage", title: "Output Voltage", max: 500 },
    { key: "outputLoad", title: "Output Load %", max: 100 },
    { key: "bypassVoltage", title: "Bypass Voltage", max: 500 },
  ],
};

export const SITE_TIMEZONE = "Asia/Kolkata";
/** Offset of the site from UTC, used to find today's midnight. */
export const SITE_UTC_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/**
 * Cluster behind the Total Consumption comparison card: every 5th-floor energy
 * meter (ZMGBMS_T1…T10), grid (D30) and generator (D66) energy, added up.
 * Found by name with PUT /api/account/load-entities-gen/{page}/{limit}.
 */
export const TOTAL_CONSUMPTION_CLUSTER = {
  id: "69cf8c8568be9480195bb430",
  name: "Gurgoan 5th floor Total Consumption",
};

/**
 * Cluster behind the "Today's DG (Generator)" box: generator energy (D66) of
 * the 5th-floor meters ZMGBMS_T1…T10. (Named "Bangalore" in IOsense; its
 * members are this floor's meters.)
 */
export const DG_CONSUMPTION_CLUSTER = {
  id: "6abd6830b04de94b0611ea83",
  name: "Bangalore 5th Floor DG Total Comsumption",
};

/**
 * Cluster behind the Peak Demand card (read as mean of means): total active power (D1, kW) of the
 * 5th-floor meters ZMGBMS_T1, T2, T3, T4, T8 and T9. The members are set in
 * IOsense; the dashboard reads whatever the cluster holds.
 */
export const PEAK_DEMAND_CLUSTER = {
  id: "6a7ec4102354935e842cb741",
  name: "gurgoan 5th floor kw insight",
};

/**
 * Cluster behind the Average Temperature card: temperature (TEMP) of the nine
 * 5th-floor climate sensors BMSINT_PP1…PP9.
 */
export const AVERAGE_TEMPERATURE_CLUSTER = {
  id: "6ad34e024073936c04e345e0",
  name: "5th Floor Average Temp",
};

export interface ZoneSensor {
  /** Name of the value inside the pop-up's data: "humidity", "temperature", "hydrogen", "d0". */
  key: string;
  label: string;
  devID: string;
  sensor: string;
  unit: string;
  /** True when the value is drawn in the trend chart; false for a card only. */
  trend: boolean;
}

export interface ZoneDetailConfig {
  title: string;
  /** Start of downloaded file names. */
  slug: string;
  /** "climate": temperature status, humidity and temperature. "leak": water-leak status from D0. */
  kind: "climate" | "leak";
  /** Data points in the order of their cards. */
  sensors: ZoneSensor[];
}

const climate = (title: string, slug: string, devID: string, extra: ZoneSensor[] = []): ZoneDetailConfig => ({
  title,
  slug,
  kind: "climate",
  sensors: [
    { key: "humidity", label: "Humidity", devID, sensor: "HMD", unit: "%", trend: true },
    { key: "temperature", label: "Temperature", devID, sensor: "TEMP", unit: "°C", trend: true },
    ...extra,
  ],
});
const leak = (title: string, slug: string, devID: string): ZoneDetailConfig => ({
  title,
  slug,
  kind: "leak",
  sensors: [{ key: "d0", label: "D0 Value", devID, sensor: "D0", unit: "", trend: true }],
});

/**
 * The detail pop-up of every zone and room of the floor plan.
 *
 * Devices: the BMSINT_PP devices, which also feed the floor plan's boxes and
 * report now. Each has a twin under an older id with the same sensors
 * (ZMGBMS_R1 … R11, ZMGBMS_R12_N; the twin's number is the PP number, so
 * BMSINT_PP6 ↔ ZMGBMS_R6), but those stopped reporting on 16 Oct 2026
 * (R5 on 3 Sep, R12_N on 10 Aug). To use a twin, change the id here.
 */
export const ZONE_DETAILS: Record<CalloutId, ZoneDetailConfig> = {
  zoneA: climate("Zone-A", "zone-a", "BMSINT_PP6"),
  zoneB: climate("Zone-B", "zone-b", "BMSINT_PP1"),
  zoneC: climate("Zone-C", "zone-c", "BMSINT_PP2"),
  zoneD: climate("Zone-D", "zone-d", "BMSINT_PP3"),
  zoneE: climate("Zone-E", "zone-e", "BMSINT_PP4"),
  zoneF: climate("Zone-F (Cafeteria)", "zone-f", "BMSINT_PP5"),
  serverRoom: climate("Server Room", "server-room", "BMSINT_PP7"),
  upsRoom: climate("UPS Room", "ups-room", "BMSINT_PP8"),
  // Hydrogen comes from its own sensor device, not from the room's temperature device.
  batteryRoom: climate("Battery Room", "battery-room", "BMSINT_PP9", [
    { key: "hydrogen", label: "Hydrogen", devID: HYDROGEN.devID, sensor: HYDROGEN.sensor, unit: "% vol", trend: false },
  ]),
  serverWld: leak("Server WLD", "server-wld", "BMSINT_PP10"),
  upsWld: leak("UPS WLD", "ups-wld", "BMSINT_PP11"),
};

/** Temperature status: below `coldBelow` is Cold, above `hotAbove` is Hot, the rest (both ends included) Normal. */
export const TEMPERATURE_STATUS_LIMITS = { coldBelow: 22, hotAbove: 24 };
