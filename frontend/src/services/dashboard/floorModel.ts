/**
 * The 3D model of a floor. Plain data, read by the pages and the server.
 *
 * A model is the architecture of one floor of one location, read from that floor's own uploaded picture
 * (planModel.ts) and corrected by its administrator (Edit 3D model): the floor's boundary, its rooms, walls,
 * columns, doors, stairs and lifts, its furniture and people, and where its equipment stands. It is kept for that
 * floor alone (floorModelStore.ts).
 *
 * What a model does NOT hold: zones, equipment, devices, sensors, parameters or values. Those are the floor's
 * dashboard's (its layout, its mapping and the settings of its elements), which is the one source for both the
 * dashboard and the 3D view (floorTree.ts puts the two together). A model only says where a piece of the
 * dashboard's equipment stands and which zone it was assigned to, by the element's own id.
 *
 * Units: the plan picture is MODEL_W wide, whatever its size in pixels; y runs down, as on the picture.
 */

export const MODEL_W = 1000;
export type Pt = [number, number];

export type RoomKind = "meeting" | "office" | "work" | "cafe" | "store" | "toilet" | "service" | "other";
export const ROOM_KINDS: { kind: RoomKind; label: string }[] = [
  { kind: "meeting", label: "Meeting room" },
  { kind: "office", label: "Office / cabin" },
  { kind: "work", label: "Workspace" },
  { kind: "cafe", label: "Cafeteria / pantry" },
  { kind: "store", label: "Store" },
  { kind: "toilet", label: "Toilet" },
  { kind: "service", label: "Plant / service room" },
  { kind: "other", label: "Other" },
];
/** A room the drawing closes off. Its name is empty when none could be read on the picture. */
export interface ModelRoom {
  id: string;
  name: string;
  kind: RoomKind;
  outline: Pt[];
}
/** outer: the building's outer wall. solid: a masonry wall. glass: a partition. */
export type WallKind = "outer" | "solid" | "glass";
export interface ModelWall {
  id: string;
  a: Pt;
  b: Pt;
  /** Its thickness. */
  t: number;
  kind: WallKind;
}
/** A box standing on the floor, by its middle. */
export interface ModelBox {
  id: string;
  x: number;
  y: number;
  w: number;
  d: number;
}
/** A door: its hinge, its width, the direction of its closed leaf from the hinge (degrees, 0 to the right, 90 down the picture) and the side it opens to. */
export interface ModelDoor {
  id: string;
  x: number;
  y: number;
  w: number;
  turn: number;
  side: 1 | -1;
}
export type TableKind = "desk" | "meeting" | "cafe" | "cabinet";
export const TABLE_KINDS: { kind: TableKind; label: string }[] = [
  { kind: "desk", label: "Workstation" },
  { kind: "meeting", label: "Meeting table" },
  { kind: "cafe", label: "Cafeteria table" },
  { kind: "cabinet", label: "Cabinet / counter" },
];
export interface ModelTable extends ModelBox {
  kind: TableKind;
  round?: true;
}
/** A chair: the table it belongs to (null: none), the direction the person in it looks (degrees, 0 to the right, 90 down the picture), and whether someone sits in it. */
export interface ModelSeat {
  id: string;
  x: number;
  y: number;
  face: number;
  table: string | null;
  person?: true;
}
/** Someone standing. */
export interface ModelPerson {
  id: string;
  x: number;
  y: number;
  face: number;
}
export interface ModelStairs extends ModelBox {
  /** The steps lie one after the other along x (true) or along y. */
  along: "x" | "y";
  steps: number;
}
/** Where a piece of the dashboard's equipment stands, and the zone it was assigned to. */
export interface ModelPlace {
  x: number;
  y: number;
  zone?: string;
}

export interface FloorModel {
  v: 1;
  /** The height of the picture, in the model's units. */
  height: number;
  /** The floor's boundary. */
  outline: Pt[];
  /** The size of a chair on the picture: people and furniture are drawn to it. */
  seat: number;
  rooms: ModelRoom[];
  walls: ModelWall[];
  columns: ModelBox[];
  doors: ModelDoor[];
  stairs: ModelStairs[];
  lifts: ModelBox[];
  tables: ModelTable[];
  seats: ModelSeat[];
  people: ModelPerson[];
  /** Corridors people walk along. */
  lanes: Pt[][];
  /** Ceiling lights over the rooms and the workspaces. */
  lights: boolean;
  equipment: Record<string, ModelPlace>;
}

/** What the reading of the picture found, and what it asks the administrator to check. */
export interface ModelReport {
  /** True: the picture was read with certainty, so the model needs no check before it is published. */
  sure: boolean;
  /** What must be checked before the model is published. */
  questions: string[];
  /** What is good to know, and stops nothing. */
  notes: string[];
  found: ModelCounts;
}
export interface ModelCounts {
  zones: number;
  rooms: number;
  walls: number;
  doors: number;
  tables: number;
  seats: number;
  people: number;
  stairs: number;
  lifts: number;
  columns: number;
}
export const countModel = (m: FloorModel, zones = 0): ModelCounts => ({ zones, rooms: m.rooms.length, walls: m.walls.length, doors: m.doors.length, tables: m.tables.length, seats: m.seats.length, people: m.seats.filter((s) => s.person).length + m.people.length, stairs: m.stairs.length, lifts: m.lifts.length, columns: m.columns.length });

/** One saved version in a floor's history. */
export interface ModelVersion {
  version: number;
  at: number;
  by: string;
  how: "read" | "edited";
  counts: ModelCounts;
  /** Made from a picture the floor had before: it is kept to look back on, and cannot be brought back. */
  earlier?: true;
}
/**
 * A floor's 3D model as its page gets it.
 * - reading: the picture is being read now. failed: it could not be (`error` says why; the draft is an empty plan to draw on). none: there is no picture to read.
 * - ready: `model` is the published model (null: none is published yet).
 * `draft` (the model being corrected), its report and the history are given only to someone who may edit the floor.
 */
export interface FloorModelView {
  state: "none" | "reading" | "failed" | "ready";
  error?: string;
  model: FloorModel | null;
  version: number;
  /** The plan's own lines (a picture of their strength, with the zones' paint, names and boxes taken out) and the part of the plan it covers, in the model's units. */
  lines: { url: string; x: number; y: number; w: number; h: number } | null;
  /** True while a draft waits for an administrator's check. Said to everyone, without the draft. */
  waiting: boolean;
  mayEdit: boolean;
  /** Changes whenever anything of this answer does: sent back, the server only says that nothing changed. */
  tag: string;
  /** When the model was last written: an editor sends it back, so two people do not overwrite each other. */
  stamp: number;
  draft?: FloorModel | null;
  report?: ModelReport | null;
  history?: ModelVersion[];
  /** How many pictures of this floor the model was read from. */
  pictures?: number;
}

/** The most a model may hold; a model over these is refused. */
export const MODEL_MAX = { rooms: 120, walls: 1200, columns: 300, doors: 200, stairs: 40, lifts: 60, tables: 900, seats: 2400, people: 200, lanes: 20, outline: 200, equipment: 200 } as const;
export const ROOM_NAME_MAX = 40;

/* ---------- geometry ---------- */

export const boundsOf = (points: Pt[]) => {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
};
export const middleOf = (points: Pt[]): Pt => {
  const b = boundsOf(points);
  return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
};
export const areaOf = (points: Pt[]): number => Math.abs(points.reduce((sum, [x1, y1], i) => sum + x1 * points[(i + 1) % points.length][1] - points[(i + 1) % points.length][0] * y1, 0)) / 2;
export function insidePoints(points: Pt[], x: number, y: number): boolean {
  let hit = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/**
 * How a model's units lie in the 3D view: the floor's boundary is centred at 0, 0 and fills the width of the
 * building's floor, or its depth when it is deeper than the building; the same scale both ways, so nothing is stretched.
 */
export interface ModelFrame {
  /** 3D units for one unit of the model. */
  k: number;
  width: number;
  depth: number;
  /** The size of people and furniture against the 5th floor's. */
  body: number;
  at: (x: number, y: number) => [number, number];
  back: (wx: number, wz: number) => Pt;
}
export const FRAME_WIDTH = 30.65;
export const FRAME_DEPTH = 20;
/** A chair as the 5th floor draws it, in 3D units (one unit is about 4 m): with chairs of this size, people have the 5th floor's size (body 1). */
const CHAIR = 0.155;
export function modelFrame(outline: Pt[], height: number, seat?: number): ModelFrame {
  const b = outline.length >= 3 ? boundsOf(outline) : { x0: 0, y0: 0, x1: MODEL_W, y1: height };
  const w = Math.max(1, b.x1 - b.x0);
  const d = Math.max(1, b.y1 - b.y0);
  const k = Math.min(FRAME_WIDTH / w, FRAME_DEPTH / d);
  const cx = (b.x0 + b.x1) / 2;
  const cy = (b.y0 + b.y1) / 2;
  const body = seat ? Math.min(1.35, Math.max(0.5, (seat * k) / CHAIR)) : 1;
  return { k, width: w * k, depth: d * k, body, at: (x, y) => [(x - cx) * k, (y - cy) * k], back: (wx, wz) => [wx / k + cx, wz / k + cy] };
}

/** The model of a floor with nothing read yet: its picture's own frame. */
export const blankModel = (height: number): FloorModel => ({ v: 1, height, outline: [[0, 0], [MODEL_W, 0], [MODEL_W, height], [0, height]], seat: 8, rooms: [], walls: [], columns: [], doors: [], stairs: [], lifts: [], tables: [], seats: [], people: [], lanes: [], lights: true, equipment: {} });
