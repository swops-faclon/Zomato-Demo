import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * The Visitor Registry: a store on the server's disk (data/visitors.json, not in the
 * repository). One profile for each Visitor ID, and a separate history of visits.
 * It stays across reloads and restarts. Nothing here deletes a profile: that is done only on an
 * authorized instruction, by hand.
 */
export interface Visitor {
  name: string;
  visitorId: string;
  registeredAt: string;
  lastVisitAt: string;
}
export interface Visit {
  name: string;
  visitorId: string;
  host: string;
  floor: number;
  at: string;
}
interface Store {
  visitors: Record<string, Visitor>;
  visits: Visit[];
}

/** The tests point this at a store of their own. */
const file = () => process.env.VISITORS_FILE || path.join(process.cwd(), "data", "visitors.json");

function read(): Store {
  const target = file();
  if (!existsSync(/* turbopackIgnore: true */ target)) return { visitors: {}, visits: [] };
  // A store that cannot be read is an error, never an empty registry: nothing may be written over it.
  const parsed = JSON.parse(readFileSync(/* turbopackIgnore: true */ target, "utf8")) as Partial<Store>;
  return { visitors: parsed.visitors ?? {}, visits: parsed.visits ?? [] };
}

function write(store: Store) {
  const target = file();
  mkdirSync(/* turbopackIgnore: true */ path.dirname(target), { recursive: true });
  // Written beside the store and then moved over it, so a crash never leaves half a file.
  const temp = `${target}.${process.pid}.tmp`;
  writeFileSync(/* turbopackIgnore: true */ temp, `${JSON.stringify(store, null, 2)}\n`, { mode: 0o600 });
  renameSync(/* turbopackIgnore: true */ temp, target);
}

/** One visitor, one key: the Visitor ID without regard to capitals or spaces. */
export const visitorKey = (visitorId: string) => visitorId.trim().toLowerCase().replace(/\s+/g, " ");

/**
 * Saves today's visit: the visitor's one profile is made, or brought up to date with the details
 * they confirmed (never a second profile for the same Visitor ID), and the visit is added to the history.
 */
export function recordVisit(name: string, visitorId: string, host: string, floor: number): { visitor: Visitor; returning: boolean } {
  const key = visitorKey(visitorId);
  const store = read();
  const now = new Date().toISOString();
  const before = store.visitors[key];
  const visitor: Visitor = { name, visitorId, registeredAt: before?.registeredAt ?? now, lastVisitAt: now };
  store.visitors[key] = visitor;
  store.visits.push({ name, visitorId, host, floor, at: now });
  write(store);
  return { visitor, returning: !!before };
}
