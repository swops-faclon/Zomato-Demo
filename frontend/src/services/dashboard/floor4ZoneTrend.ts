import "server-only";
import { readFloor4Layout } from "./floor4Layout";
import { MappingError, readFloor4Mapping } from "./floor4Mapping";
import { floor4ZoneConfig } from "./floor4Zone";
import type { Period } from "./period";
import type { ZoneTrend } from "./zone";
import { sensorTrend } from "./zoneTrend";

/**
 * A 4th-floor zone's pop-up data: the latest reading and the trend of the sensors its Temperature
 * and Humidity are mapped to, for the signed-in user's organisation. The same read as a 5th-floor zone.
 */
export async function getFloor4ZoneTrend(session: { token: string; organisation?: string }, zoneId: string, period: Period): Promise<ZoneTrend> {
  const zone = readFloor4Layout(session.organisation).zones.find((z) => z.id === zoneId);
  if (!zone) throw new MappingError("Unknown zone.");
  const config = floor4ZoneConfig(zone, readFloor4Mapping(session.organisation));
  if (config.sensors.length === 0) throw new MappingError(`${zone.title}: no Temperature or Humidity is mapped yet.`);
  return sensorTrend(session.token, zone.id, config, period);
}
