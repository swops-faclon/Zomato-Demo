/**
 * What an area of a pop-up holds while Configure Pop-up is open, and what it is saved as. An area is mapped in the same
 * three ways as a row of the EDIT table: Direct (devices and sensors, worked out by an operation), Cluster or Image.
 */
import type { AreaIcon } from "@/services/dashboard/areaIcon";
import type { ClusterPanel, ElementOperator, PopupArea } from "@/services/dashboard/elementConfig";
import { mappingSetting, NO_DRAFT, NOT_MAPPED, rowStatus, sourceOfDraft, status, type ClusterStates, type Draft, type RowStatus } from "./mappingDraft";

/** (Its icon goes with it as it is: nothing of the mapping depends on it.) */
export interface AreaDraft extends Pick<PopupArea, "id" | "label" | "box" | "fill">, AreaIcon {
  /** Direct: the inputs and their operation; null: none was added. */
  direct: ElementOperator | null;
  /** Cluster or Image, when it is `on`; off: Direct. What was filled in stays while another way is looked at. */
  map: Draft;
}

export function areaDraftOf({ operator, cluster, image, ...area }: PopupArea): AreaDraft {
  if (image) return { ...area, direct: null, map: { ...NO_DRAFT, on: true, kind: "image", image: image.image, conditions: image.conditions } };
  if (!cluster || !operator) return { ...area, direct: operator, map: NO_DRAFT };
  const picked = { clusterID: cluster.clusterID, operation: operator.operation, parameter: operator.parameter ?? "" } as const;
  return { ...area, direct: null, map: { ...NO_DRAFT, on: true, kind: "cluster", ...picked, saved: { ...picked, name: cluster.name ?? "", operator } } };
}

/** The area as it is saved. */
export function areaOf({ direct, map, ...area }: AreaDraft): PopupArea {
  if (!map.on) return { ...area, operator: direct };
  const source = sourceOfDraft(map);
  const { operator = null, image } = mappingSetting(map);
  return { ...area, operator, ...(operator && source?.mode === "cluster" ? { cluster: { clusterID: source.clusterID } } : {}), ...(image ? { image } : {}) };
}

/** Where an area stands. `states`: the clusters read so far. */
export function areaStatus({ direct, map }: AreaDraft, states: ClusterStates, panel: ClusterPanel): RowStatus {
  if (map.on) return rowStatus(map, states, panel);
  if (!direct) return NOT_MAPPED;
  return direct.inputs.length && direct.inputs.every((x) => x.devID && x.sensor) ? status("Mapped", "good") : status("Select a device and a sensor", "wait", true);
}
