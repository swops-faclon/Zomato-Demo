import type { ZoneDetailConfig, ZoneSensor } from "./config";
import { zoneWidget, type Floor4Layout, type Floor4Mapping, type Floor4Values } from "./floor4";

/**
 * The pop-up of a 4th-floor zone, in the shape of the 5th floor's: its title and the sensors its
 * Temperature and Humidity are mapped to (EDIT). A reading that is not mapped has no card and no line.
 */
export function floor4ZoneConfig(zone: Floor4Layout["zones"][number], mapping: Floor4Mapping, values: Floor4Values = {}): ZoneDetailConfig {
  const sensors: ZoneSensor[] = [];
  for (const [key, label, unit] of [["humidity", "Humidity", "%"], ["temperature", "Temperature", "°C"]] as const) {
    const id = zoneWidget(zone.id, key);
    const source = mapping[id];
    if (source?.mode === "sensor") sensors.push({ key, label, devID: source.devID, sensor: source.sensor, unit: values[id]?.unit || unit, trend: true });
  }
  return { title: zone.title, slug: `4th-floor-${zone.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "zone"}`, kind: "climate", sensors };
}
