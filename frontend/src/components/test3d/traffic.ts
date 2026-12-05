/**
 * Traffic of the campus round the building: the routes, the vehicles on them and one step of
 * their movement. Plain arithmetic with no drawing, so it can be run and checked on its own.
 * Decoration only: it reads and changes no data of the building.
 *
 * Traffic keeps to the left. Public road: the lane next to the gate runs to +x, the far lane
 * to -x. Inner road: the lane next to the building runs to +x, the other to -x.
 */
type Vec2 = [number, number];
export type VehicleType = "sedan" | "suv" | "van" | "truck";

interface Route {
  points: Vec2[];
  /** Distance of each point from the start. */
  at: number[];
  length: number;
  /** Highest speed allowed at each point: slower in turns, and slowing down before them. */
  limit: number[];
}

/** A route through way-points, with each corner rounded by `radius`. `speed` gives the limit at a place. */
function route(way: Vec2[], radius: number, speed: (p: Vec2) => number, turnSpeed: number): Route {
  const points: Vec2[] = [];
  const turn: boolean[] = [];
  const add = (p: Vec2, inTurn: boolean) => {
    points.push(p);
    turn.push(inTurn);
  };
  const line = (a: Vec2, b: Vec2) => {
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5));
    for (let i = points.length ? 1 : 0; i <= n; i++) add([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n], false);
  };
  let from = way[0];
  for (let i = 1; i < way.length; i++) {
    const corner = way[i];
    const next = way[i + 1];
    if (!next) {
      line(from, corner);
      break;
    }
    const unit = (a: Vec2, b: Vec2): Vec2 => {
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
    };
    const [u, v] = [unit(from, corner), unit(corner, next)];
    const start: Vec2 = [corner[0] - u[0] * radius, corner[1] - u[1] * radius];
    const end: Vec2 = [corner[0] + v[0] * radius, corner[1] + v[1] * radius];
    line(from, start);
    // The corner itself: a curve from `start` to `end` that leans on the corner point.
    for (let k = 1; k <= 10; k++) {
      const t = k / 10;
      add([(1 - t) * (1 - t) * start[0] + 2 * (1 - t) * t * corner[0] + t * t * end[0], (1 - t) * (1 - t) * start[1] + 2 * (1 - t) * t * corner[1] + t * t * end[1]], true);
    }
    from = end;
  }
  const at = [0];
  for (let i = 1; i < points.length; i++) at.push(at[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  const limit = points.map((p, i) => (turn[i] ? turnSpeed : speed(p)));
  // Brake in good time before a slower stretch.
  for (let i = points.length - 2; i >= 0; i--) limit[i] = Math.min(limit[i], Math.sqrt(limit[i + 1] ** 2 + 2 * 3.5 * (at[i + 1] - at[i])));
  return { points, at, length: at[at.length - 1], limit };
}

/** Place, direction and speed limit at a distance along a route. */
export function locate(r: Route, s: number, out: { x: number; z: number; dx: number; dz: number; limit: number }) {
  let lo = 0;
  let hi = r.at.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (r.at[mid] <= s) lo = mid;
    else hi = mid;
  }
  const [a, b] = [r.points[lo], r.points[hi]];
  const span = r.at[hi] - r.at[lo] || 1;
  const k = Math.min(1, Math.max(0, (s - r.at[lo]) / span));
  out.x = a[0] + (b[0] - a[0]) * k;
  out.z = a[1] + (b[1] - a[1]) * k;
  out.dx = (b[0] - a[0]) / span;
  out.dz = (b[1] - a[1]) / span;
  out.limit = r.limit[lo] + (r.limit[hi] - r.limit[lo]) * k;
}

/** Distance along a route of the point nearest to a place. */
function nearest(r: Route, p: Vec2) {
  let best = 0;
  let bestD = Infinity;
  r.points.forEach((q, i) => {
    const d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2;
    if (d < bestD) [best, bestD] = [i, d];
  });
  return r.at[best];
}

const ROAD_END = 52;
const NEAR_LANE = 29.75;
const FAR_LANE = 33.25;
const ROAD_SPEED = 7.5;
const SITE_SPEED = 3.2;

/** Straight through on the public road, each way. */
const THROUGH_EAST = route([[-ROAD_END, NEAR_LANE], [ROAD_END, NEAR_LANE]], 0, () => ROAD_SPEED, ROAD_SPEED);
const THROUGH_WEST = route([[ROAD_END, FAR_LANE], [-ROAD_END, FAR_LANE]], 0, () => ROAD_SPEED + 0.8, ROAD_SPEED);
/**
 * A visit to the site: in at the gate, along the inner road to its west end and round, past the
 * entrance, round at the east end, back to the gate and out. Every turn is to the left or a
 * U-turn at a road end, so the route never crosses a garden, a kerb line or the building.
 */
const VISIT = route(
  [[-ROAD_END, NEAR_LANE], [-2.4, NEAR_LANE], [-2.4, 17], [-34.2, 17], [-34.2, 14], [41.5, 14], [41.5, 17], [2.4, 17], [2.4, NEAR_LANE], [ROAD_END, NEAR_LANE]],
  1.5,
  (p) => (p[1] > 27.5 ? ROAD_SPEED : SITE_SPEED),
  2.1,
);

/** Where a vehicle halts on its route: at a gate barrier (which then rises) or to set people down. */
interface Halt {
  s: number;
  wait: number;
  gate?: 0 | 1;
  /** Give way: stay here while another vehicle is in this stretch [x0, z0, x1, z1]. */
  clear?: [number, number, number, number];
}
const ENTRY_HALT = nearest(VISIT, [-2.4, 23.9]);
const EXIT_HALT = nearest(VISIT, [2.4, 18.9]);
const halts = (place: Vec2, wait: number): Halt[] => [
  { s: ENTRY_HALT, wait: 1.4, gate: 0 },
  { s: nearest(VISIT, place), wait },
  { s: EXIT_HALT, wait: 1.4, gate: 1 },
  // At the public road: wait for a gap in the traffic coming along the near lane.
  { s: nearest(VISIT, [2.4, 25.9]), wait: 0.4, clear: [-17, 28.4, 7.5, 31.2] },
];

export interface Plan {
  type: VehicleType;
  color: string;
  route: Route;
  start: number;
  halts?: Halt[];
}
/** Earlier in the list means right of way where two routes meet. */
export const PLANS: Plan[] = [
  { type: "sedan", color: "#D9DEE3", route: THROUGH_EAST, start: 6 },
  { type: "truck", color: "#2F6DA8", route: THROUGH_EAST, start: 38 },
  { type: "suv", color: "#1F2933", route: THROUGH_EAST, start: 72 },
  { type: "suv", color: "#7A8794", route: THROUGH_WEST, start: 12 },
  { type: "sedan", color: "#8C1C24", route: THROUGH_WEST, start: 40 },
  { type: "van", color: "#F2F4F6", route: THROUGH_WEST, start: 66 },
  { type: "sedan", color: "#1D4E89", route: THROUGH_WEST, start: 90 },
  { type: "sedan", color: "#3C4A3E", route: VISIT, start: nearest(VISIT, [-20, 17]), halts: halts([0.5, 14], 5) },
  { type: "van", color: "#E8B93A", route: VISIT, start: nearest(VISIT, [22, 14]), halts: halts([13.5, 14], 7) },
];

/** How far each gate barrier is raised: 0 down, 1 up. Index 0 is the way in, 1 the way out. */
export const gates = [0, 0];

export interface Moving {
  s: number;
  v: number;
  halt: number;
  waited: number;
  x: number;
  z: number;
  dx: number;
  dz: number;
}
export const startState = (): Moving[] =>
  PLANS.map((p) => ({ s: p.start, v: 0, halt: p.halts ? Math.max(0, p.halts.findIndex((h) => h.s > p.start)) : 0, waited: 0, x: 0, z: 0, dx: 1, dz: 0 }));

const probe = { x: 0, z: 0, dx: 0, dz: 0, limit: 0 };
/** Distance kept between the middles of two vehicles, one behind the other. */
const GAP = 5.2;

/** Moves every vehicle, and the two barriers, on by `dt` seconds. */
export function step(state: Moving[], dt: number) {
  PLANS.forEach((plan, i) => {
    locate(plan.route, state[i].s, probe);
    Object.assign(state[i], { x: probe.x, z: probe.z, dx: probe.dx, dz: probe.dz });
  });
  const wanted = [0, 0];
  PLANS.forEach((plan, i) => {
    const me = state[i];
    locate(plan.route, me.s, probe);
    let target = probe.limit;
    let blocked = false;
    // Keep clear of a vehicle ahead on the way: one going the same way, or one with right of way.
    const reach = GAP + 1 + me.v * 0.9;
    for (let ahead = 1.2; ahead <= reach && !blocked; ahead += 1.0) {
      locate(plan.route, (me.s + ahead) % plan.route.length, probe);
      for (let j = 0; j < state.length; j++) {
        if (j === i) continue;
        const other = state[j];
        if ((other.x - probe.x) ** 2 + (other.z - probe.z) ** 2 > 2.6) continue;
        if (j < i || other.dx * me.dx + other.dz * me.dz > 0.3) {
          target = Math.min(target, Math.sqrt(2 * 6 * Math.max(0, ahead - GAP)));
          blocked = true;
          break;
        }
      }
    }
    const halt = plan.halts?.[me.halt];
    if (halt) {
      const left = halt.s - me.s;
      if (halt.gate !== undefined && left < 2.5) wanted[halt.gate] = 1;
      if (left > 0.06) target = Math.min(target, Math.max(blocked ? 0 : 0.35, Math.sqrt(2 * 3.5 * left)));
      else {
        target = 0;
        me.v = 0;
        me.waited += dt;
        const [x0, z0, x1, z1] = halt.clear ?? [0, 0, 0, 0];
        const busy = !!halt.clear && state.some((o, j) => j !== i && o.x > x0 && o.x < x1 && o.z > z0 && o.z < z1);
        if (me.waited > halt.wait && !busy && (halt.gate === undefined || gates[halt.gate] > 0.95)) {
          me.halt += 1;
          me.waited = 0;
        }
      }
    }
    // Hold the barrier up until the vehicle is clear of it.
    plan.halts?.forEach((h) => {
      if (h.gate !== undefined && me.s > h.s && me.s < h.s + 7) wanted[h.gate] = 1;
    });
    me.v += Math.max(-9 * dt, Math.min(2.6 * dt, target - me.v));
    me.s += Math.max(0, me.v) * dt;
    if (me.s >= plan.route.length) {
      me.s -= plan.route.length;
      me.halt = 0;
      me.waited = 0;
    }
  });
  gates.forEach((open, g) => {
    gates[g] = Math.max(0, Math.min(1, open + (wanted[g] ? 1 : -1) * dt * 0.9));
  });
}
