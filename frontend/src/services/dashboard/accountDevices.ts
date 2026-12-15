import "server-only";
import { findUserDevices, type Device } from "@/services/iosense";

/**
 * The devices of the signed-in account with their sensors, as IOsense names them. The whole list is read in pages; the
 * names of the last list are used for 10 minutes, and then a new list is asked for beside the next use of them.
 */
export type NamedDevice = Pick<Device, "devID" | "devName" | "sensors">;

const PAGE = 200;
const MAX_PAGES = 25;
const KEEP_MS = 10 * 60_000;
const MAX_KEPT = 50;
const kept = new Map<string, { at: number; names: Map<string, NamedDevice> }>();
const asking = new Map<string, Promise<NamedDevice[]>>();

/** The list as it is in the account now, sorted by name. */
export function readDevices(token: string): Promise<NamedDevice[]> {
  const running = asking.get(token);
  if (running) return running;
  const work = (async () => {
    const devices: NamedDevice[] = [];
    const seen = new Set<string>();
    for (let page = 1; page <= MAX_PAGES; page++) {
      const { devices: list, totalCount } = await findUserDevices(token, page, PAGE);
      for (const d of list) {
        if (seen.has(d.devID)) continue;
        seen.add(d.devID);
        devices.push({ devID: d.devID, devName: d.devName, sensors: d.sensors });
      }
      if (list.length === 0 || devices.length >= totalCount) break;
    }
    devices.sort((a, b) => a.devName.localeCompare(b.devName));
    kept.delete(token);
    kept.set(token, { at: Date.now(), names: new Map(devices.map((d) => [d.devID, d])) });
    if (kept.size > MAX_KEPT) kept.delete(kept.keys().next().value as string);
    return devices;
  })().finally(() => asking.delete(token));
  asking.set(token, work);
  return work;
}

async function names(token: string): Promise<Map<string, NamedDevice>> {
  const hit = kept.get(token);
  if (!hit) {
    await readDevices(token);
    return kept.get(token)?.names ?? new Map();
  }
  if (Date.now() - hit.at > KEEP_MS) readDevices(token).catch((e) => console.error("[devices] could not read the names again:", (e as Error)?.message));
  return hit.names;
}

/** A sensor with no name in IOsense (or only a sign such as ".") is called this, never by its ID. */
export const UNNAMED_PARAMETER = "Unnamed parameter";

/** What the device and the sensor of each reading are called in IOsense, in plain words and with no ID. */
export async function namesOf(token: string, readings: { devID: string; sensor: string }[]): Promise<{ device: string; parameter: string }[]> {
  const all = await names(token);
  const unnamed = new Map<string, string>();
  return readings.map(({ devID, sensor }) => {
    const d = all.get(devID);
    const said = (d?.sensors.find((s) => s.sensorId === sensor)?.sensorName ?? "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim();
    // (findUserDevices gives the ID of a device or sensor that has no name.)
    const parameter = said && said !== sensor && /[\p{L}\p{N}]/u.test(said) ? said.slice(0, 120) : UNNAMED_PARAMETER;
    let device = (d?.devName ?? "").replace(/\s+/g, " ").trim();
    if (!device || device === devID) {
      if (!unnamed.has(devID)) unnamed.set(devID, `Device ${unnamed.size + 1}`);
      device = unnamed.get(devID)!;
    }
    return { device, parameter };
  });
}
