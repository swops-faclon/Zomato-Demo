import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import sharp from "sharp";
import { FLOOR4_LABEL_MAX, FLOOR4_PLAN_VIEW as VIEW, FLOOR4_ZONE_NAME_MAX } from "./floor4";
import { keepFloor4Detected, readFloor4Detected, readFloor4Image } from "./floor4Layout";
import { floorOfKey } from "./floors";

/**
 * Reads a floor's plan picture with Claude (vision) and lists what can be recognised on it: rooms
 * and zones with where they are, and equipment names with what they are. It is floor layout
 * information only: no device ID, sensor ID, tag or mapping is asked for, kept or changed, and
 * nothing is applied to the floor until the user has looked at the list and applies it.
 *
 * The picture is sent to the Anthropic API from this server. With no API credential on the server
 * (ANTHROPIC_API_KEY in .env.local), the reading is not available and the layout is entered by hand.
 */
export class DetectError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

export const DETECT_CATEGORIES = ["eb", "dg", "ahu", "csu", "vrv", "yoga", "other"] as const;
export type DetectCategory = (typeof DETECT_CATEGORIES)[number];

export interface DetectedZone {
  /** As written on the plan; empty when it could not be read. */
  name: string;
  /** What kind of space it is (meeting room, corridor, …), as far as the plan shows. */
  kind: string;
  /** Its box on the plan, in the drawing's own units. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** True when the name or the box is not certain: the user checks it. */
  review: boolean;
}
export interface DetectedEquipment {
  category: DetectCategory;
  name: string;
  x: number;
  y: number;
  /** The name of the zone it stands in, when that is clear; else empty. */
  zone: string;
  review: boolean;
}
export interface Detected {
  at: number;
  zones: DetectedZone[];
  equipment: DetectedEquipment[];
  /** What could not be read, in the reader's words. */
  notes: string;
}

/** True when the server can ask Claude. */
export const detectConfigured = () => !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);

const MAX_EDGE = 2000;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["zones", "equipment", "notes"],
  properties: {
    zones: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "kind", "x", "y", "width", "height", "confident"],
        properties: {
          name: { type: "string", description: "The name written on the plan for this room or zone, exactly as written. Empty string when no name is written or it cannot be read." },
          kind: { type: "string", description: "What the space is, in one or two words (meeting room, open office, corridor, cafeteria, server room, toilet, lobby, staircase, lift, unknown)." },
          x: { type: "integer", description: "Left edge of the space's bounding box, in pixels of the image." },
          y: { type: "integer", description: "Top edge, in pixels of the image." },
          width: { type: "integer" },
          height: { type: "integer" },
          confident: { type: "boolean", description: "False when the name or the extent of the space is not clear." },
        },
      },
    },
    equipment: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["category", "name", "x", "y", "zone", "confident"],
        properties: {
          category: { type: "string", enum: [...DETECT_CATEGORIES], description: "eb: grid (EB) supply source, incomer or panel. dg: diesel generator source. ahu: air handling unit. csu: ceiling suspended unit. vrv: VRV / VRF unit. yoga: air purifier. other: any other named equipment." },
          name: { type: "string", description: "The name or label written on the plan for this equipment, exactly as written. Empty string when it cannot be read." },
          x: { type: "integer", description: "Centre of the equipment's symbol or label, in pixels of the image." },
          y: { type: "integer" },
          zone: { type: "string", description: "The name (as given in zones) of the room or zone it stands in; empty string when not clear." },
          confident: { type: "boolean" },
        },
      },
    },
    notes: { type: "string", description: "One or two sentences on what could not be recognised. Empty when everything was clear." },
  },
} as const;

const PROMPT = (width: number, height: number) => `This image is the architectural floor plan of one floor of an office building. It is ${width} pixels wide and ${height} pixels high; the origin is the top left corner.

List what the plan itself shows:
1. Every room, zone, corridor and open area you can recognise, with the name written on the plan and its bounding box in pixels.
2. Every piece of equipment that the plan names or marks with a label or symbol you can read: EB (grid) sources, DG (generator) sources, AHUs, CSUs, VRV units, air purifiers, and other named equipment.

Rules:
- Report only what is visible on this plan. Do not guess a name, a count or a piece of equipment. A floor plan with no equipment marked has an empty equipment list.
- When a name cannot be read, give an empty name and set confident to false. When the extent of a space is unclear, give your best box and set confident to false.
- Write names exactly as on the plan.
- Do not report device IDs, sensor IDs, tags, serial numbers, network addresses or any other technical identifier, even when one is printed on the plan: this is layout information only.
- Give coordinates as whole pixels of this image.`;

/** The floor's picture as a PNG that fits the model's limits, with its size. The 4th floor without a picture of its own uses its first drawing. */
async function pictureOf(organisation: string): Promise<{ png: Buffer; width: number; height: number }> {
  let bytes = readFloor4Image(organisation)?.bytes ?? null;
  if (!bytes && !floorOfKey(organisation)) bytes = readFileSync(/* turbopackIgnore: true */ path.join(process.cwd(), "public", "dashboard", "floorplan-4.svg"));
  if (!bytes) throw new DetectError("This floor has no picture of its layout yet. Upload one first.");
  try {
    const { data, info } = await sharp(bytes, { density: 144 }).flatten({ background: "#ffffff" }).resize({ width: MAX_EDGE, height: MAX_EDGE, fit: "inside", withoutEnlargement: true }).png().toBuffer({ resolveWithObject: true });
    return { png: data, width: info.width, height: info.height };
  } catch (e) {
    console.error("[detect] could not read the picture:", (e as Error)?.message);
    throw new DetectError("The picture of this floor could not be read as an image.");
  }
}

const text = (raw: unknown, max: number) => (typeof raw === "string" ? raw.replace(/[\u0000-\u001F\u007F<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");
const whole = (raw: unknown) => (typeof raw === "number" && Number.isFinite(raw) ? raw : 0);

/**
 * From pixels of the picture to the drawing's own units. The plan draws the picture inside its
 * drawing area with its proportions kept and in the middle, so the same is done here.
 */
function toPlan(width: number, height: number) {
  const scale = Math.min(VIEW.width / width, VIEW.height / height);
  const left = VIEW.x + (VIEW.width - width * scale) / 2;
  const top = VIEW.y + (VIEW.height - height * scale) / 2;
  const inX = (px: number) => Math.round(Math.min(VIEW.x + VIEW.width, Math.max(VIEW.x, left + Math.min(width, Math.max(0, px)) * scale)));
  const inY = (py: number) => Math.round(Math.min(VIEW.y + VIEW.height, Math.max(VIEW.y, top + Math.min(height, Math.max(0, py)) * scale)));
  return { inX, inY };
}

/** What Claude answered, kept only in the shape and limits this app uses. */
function shape(raw: unknown, width: number, height: number): Detected {
  const sent = (typeof raw === "object" && raw !== null ? raw : {}) as { zones?: unknown; equipment?: unknown; notes?: unknown };
  const { inX, inY } = toPlan(width, height);
  const zones: DetectedZone[] = [];
  for (const entry of Array.isArray(sent.zones) ? sent.zones.slice(0, 60) : []) {
    const z = (typeof entry === "object" && entry !== null ? entry : {}) as Record<string, unknown>;
    const [x1, y1] = [inX(whole(z.x)), inY(whole(z.y))];
    const [x2, y2] = [inX(whole(z.x) + whole(z.width)), inY(whole(z.y) + whole(z.height))];
    if (x2 - x1 < 4 || y2 - y1 < 4) continue;
    const name = text(z.name, FLOOR4_ZONE_NAME_MAX);
    zones.push({ name, kind: text(z.kind, 30), x: x1, y: y1, width: x2 - x1, height: y2 - y1, review: !name || z.confident !== true });
  }
  const equipment: DetectedEquipment[] = [];
  for (const entry of Array.isArray(sent.equipment) ? sent.equipment.slice(0, 80) : []) {
    const e = (typeof entry === "object" && entry !== null ? entry : {}) as Record<string, unknown>;
    const category = DETECT_CATEGORIES.find((c) => c === e.category) ?? "other";
    const name = text(e.name, FLOOR4_LABEL_MAX);
    const zone = text(e.zone, FLOOR4_ZONE_NAME_MAX);
    equipment.push({ category, name, x: inX(whole(e.x)), y: inY(whole(e.y)), zone: zones.some((z) => z.name && z.name === zone) ? zone : "", review: !name || e.confident !== true });
  }
  return { at: Date.now(), zones, equipment, notes: text(sent.notes, 400) };
}

/** What the last reading of this floor's picture found, or null when none was made. */
export function readDetected(organisation: string | undefined): Detected | null {
  const kept = readFloor4Detected(organisation) as Partial<Detected> | null;
  return kept && Array.isArray(kept.zones) && Array.isArray(kept.equipment) && typeof kept.at === "number" ? { at: kept.at, zones: kept.zones, equipment: kept.equipment, notes: typeof kept.notes === "string" ? kept.notes : "" } : null;
}

/**
 * Reads the floor's picture again and keeps what was found, for the summary. Nothing of the floor
 * (zones, equipment, mapping) is changed by it.
 */
export async function detectFloor(session: { organisation?: string }): Promise<Detected> {
  if (!session.organisation) throw new DetectError("Your organisation is not known, so the picture cannot be read. Sign in again with a new SSO token.");
  if (!detectConfigured()) throw new DetectError("Reading the picture is not set up on this server: it needs an Anthropic API key (ANTHROPIC_API_KEY). Until then, enter the zones and the equipment by hand.", 503);
  const { png, width, height } = await pictureOf(session.organisation);
  const client = new Anthropic();
  let answer: string;
  try {
    const response = await client.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      output_config: { effort: "high", format: { type: "json_schema", schema: SCHEMA } },
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: "image/png", data: png.toString("base64") } },
            { type: "text", text: PROMPT(width, height) },
          ],
        },
      ],
    });
    if (response.stop_reason === "refusal") throw new DetectError("The picture could not be read by the image reader. Enter the zones and the equipment by hand.", 502);
    if (response.stop_reason === "max_tokens") throw new DetectError("The picture has more on it than one reading can list. Enter the zones and the equipment by hand, or use a simpler picture.", 502);
    answer = response.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("");
  } catch (e) {
    if (e instanceof DetectError) throw e;
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new DetectError("The Anthropic API key of this server was refused. Check ANTHROPIC_API_KEY.", 503);
    if (e instanceof Anthropic.RateLimitError) throw new DetectError("The image reader is busy. Try again in a minute.", 503);
    if (e instanceof Anthropic.APIError) {
      console.error("[detect] Anthropic API error:", e.status, e.message);
      throw new DetectError("The image reader did not answer. Try again, or enter the zones and the equipment by hand.", 502);
    }
    throw e;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(answer);
  } catch {
    throw new DetectError("The image reader gave an answer that could not be used. Try again.", 502);
  }
  const detected = shape(parsed, width, height);
  keepFloor4Detected(session.organisation, detected);
  return detected;
}
