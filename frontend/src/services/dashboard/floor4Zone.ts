import type { ZoneDetailConfig, ZoneSensor } from "./config";
import { areaHumidityWidget, areaWidget, type DesignArea } from "./design";
import { zoneWidget, type Floor4Layout, type Floor4Mapping, type Floor4Values } from "./floor4";

const slugOf = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "zone";

/** The sensors of a pop-up: Humidity then Temperature, each one only when EDIT maps it to a sensor. */
function climateSensors(ids: { humidity: string; temperature: string }, mapping: Floor4Mapping, values: Floor4Values): ZoneSensor[] {
  const sensors: ZoneSensor[] = [];
  for (const [key, label, unit] of [["humidity", "Humidity", "%"], ["temperature", "Temperature", "°C"]] as const) {
    const source = mapping[ids[key]];
    if (source?.mode === "sensor") sensors.push({ key, label, devID: source.devID, sensor: source.sensor, unit: values[ids[key]]?.unit || unit, trend: true });
  }
  return sensors;
}

/**
 * The pop-up of a 4th-floor zone, in the shape of the 5th floor's: its title and the sensors its
 * Temperature and Humidity are mapped to (EDIT). A reading that is not mapped has no card and no line.
 */
export function floor4ZoneConfig(zone: Floor4Layout["zones"][number], mapping: Floor4Mapping, values: Floor4Values = {}): ZoneDetailConfig {
  const sensors = climateSensors({ humidity: zoneWidget(zone.id, "humidity"), temperature: zoneWidget(zone.id, "temperature") }, mapping, values);
  return { title: zone.title, slug: `4th-floor-${slugOf(zone.title)}`, kind: "climate", sensors };
}

/** The same pop-up for a name on a design's floor plan: its Temperature and (optional) Humidity. */
export function designAreaZoneConfig(area: DesignArea, mapping: Floor4Mapping, values: Floor4Values = {}): ZoneDetailConfig {
  const sensors = climateSensors({ humidity: areaHumidityWidget(area.id), temperature: areaWidget(area.id) }, mapping, values);
  return { title: area.name, slug: `floor-${slugOf(area.name)}`, kind: "climate", sensors };
}
