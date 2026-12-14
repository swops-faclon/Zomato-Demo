import "server-only";
import { readFloor4Layout } from "./floor4Layout";
import { MappingError, readFloor4Mapping } from "./floor4Mapping";
import { designAreaZoneConfig, floor4ZoneConfig } from "./floor4Zone";
import type { Period } from "./period";
import type { CalloutId } from "./types";
import type { ZoneTrend } from "./zone";
import { sensorTrend } from "./zoneTrend";

/**
 * A 4th-floor zone's pop-up data: the latest reading and the trend of the sensors its Temperature
 * and Humidity are mapped to, for the signed-in user's organisation. The same read as a 5th-floor zone.
 */
export async function getFloor4ZoneTrend(session: { token: string; organisation?: string }, zoneId: string, period: Period): Promise<ZoneTrend> {
  const layout = readFloor4Layout(session.organisation);
  const mapping = readFloor4Mapping(session.organisation);
  // A design floor's zones are the names written on its plan.
  const area = layout.design?.areas.find((a) => a.id === zoneId);
  const zone = area ? null : layout.zones.find((z) => z.id === zoneId);
  if (!area && !zone) throw new MappingError("Unknown zone.");
  const config = area ? designAreaZoneConfig(area, mapping) : floor4ZoneConfig(zone!, mapping);
  if (config.sensors.length === 0) throw new MappingError(`${config.title}: no Temperature or Humidity is mapped yet.`);
  // The trend names the zone it is for; a design area's id is a plain name, in the zone ids' place.
  return sensorTrend(session.token, (area ? area.id : zone!.id) as CalloutId, config, period);
}
