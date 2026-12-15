/**
 * The ground a floor's things stand on in the 3D view. The 5th floor, and the 4th floor while it shows its
 * first-drawn plan, stand on the building's own plan (model.ts). Every other floor stands on its own: on its
 * 3D model (floorModel.ts) when it has one, else on its own picture, in the picture's own proportions.
 */
import type { Floor4Layout } from "@/services/dashboard/floor4";
import { MODEL_W, modelFrame, type FloorModel, type ModelFrame } from "@/services/dashboard/floorModel";
import { floorTree, modelZones, placesOf, planMap, type FloorTree, type ModelZone } from "@/services/dashboard/floorTree";
import { FLOOR, type Vec2 } from "./model";

export interface Ground {
  frame: ModelFrame;
  width: number;
  depth: number;
  /** The size of people, furniture and walls against the 5th floor's. */
  body: number;
  /** The strip in front of the floor, for equipment whose place is not known. */
  dockZ: number;
  /** A point of the dashboard's plan in the 3D view. */
  world: (x: number, y: number) => Vec2;
  /** The floor's picture in the 3D view: its middle and its size. */
  picture: { at: Vec2; size: Vec2 };
  model: FloorModel | null;
  tree: FloorTree;
  zones: ModelZone[];
  /** With a model: where each piece of equipment stands, and in which zone. */
  places?: Record<string, { at: Vec2 | null; zone: string | null; how: "given" | "named" | "none" }>;
}

/** The proportions of a floor's picture (height for a width of MODEL_W) as far as its layout tells them. */
function pictureHeight(layout: Floor4Layout): number {
  const box = layout.design?.plan ?? layout.design?.frame;
  return box ? (box.h / box.w) * MODEL_W : (FLOOR.depth / FLOOR.width) * MODEL_W;
}

export function groundOf(layout: Floor4Layout, model: FloorModel | null, /** Height of the picture for a width of MODEL_W, when it is known from the picture itself. */ height?: number): Ground {
  const tall = model?.height ?? height ?? pictureHeight(layout);
  const frame = modelFrame(model?.outline ?? [], tall, model?.seat);
  const map = planMap(layout, tall);
  const tree = floorTree(layout);
  const zones = modelZones(tree, map, model);
  const places = placesOf(tree, zones, model);
  const top = frame.at(0, 0);
  const end = frame.at(MODEL_W, tall);
  return {
    frame,
    width: frame.width,
    depth: frame.depth,
    body: frame.body,
    dockZ: frame.depth / 2 + 2.1,
    world: (x, y) => frame.at(...map.toModel(x, y)),
    picture: { at: [(top[0] + end[0]) / 2, (top[1] + end[1]) / 2], size: [end[0] - top[0], end[1] - top[1]] },
    model,
    tree,
    zones,
    places: Object.fromEntries(Object.entries(places).map(([id, p]) => [id, { at: p.at ? frame.at(...p.at) : null, zone: p.zone, how: p.how }])),
  };
}
