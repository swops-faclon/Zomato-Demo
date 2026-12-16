/**
 * What a row of the EDIT table holds while the table is open, and what it is saved as. An element is mapped in one of
 * three ways: Direct (a device and sensor), Cluster or Image.
 */
import type { Floor4Source, Floor4Widget } from "@/services/dashboard/floor4";
import { clusterProblem, pickedView, type ClusterPanel, type ClusterProblem, type ClusterView, type ElementOperator, type ElementSetting, type ImageCondition, type Operation, type ParameterOperator } from "@/services/dashboard/elementConfig";

/** A condition of an image being filled in: what is not picked yet is empty. */
export type ConditionDraft = Omit<ImageCondition, "operator"> & { operator: ImageCondition["operator"] | "" };

export interface Draft {
  /** Cluster / Image Mapping: off is Direct. */
  on: boolean;
  kind: "cluster" | "image";
  /** Direct mapping. */
  devID: string;
  sensor: string;
  /** Cluster. `parameter`: the Operator Parameter; `operation`: the Cluster Operator. */
  clusterID: string;
  operation: Operation | "";
  parameter: ParameterOperator | "";
  /** The parameters of the cluster that are used, by name; null: all of them, and none was ever picked. */
  parameters: string[] | null;
  /** Image. */
  image: string | null;
  conditions: ConditionDraft[];
  /** The cluster as it was saved, with the operator it is shown with and the one that is kept while nothing of it is changed. */
  saved: { clusterID: string; name: string; operation: Operation | ""; parameter: ParameterOperator | ""; parameters: string[] | null; operator: ElementOperator | undefined } | null;
}

/** The Operator Parameter of a cluster that was saved with none: the one that gives the figure its card shows. */
const PARAMETER_OF: Record<Operation, ParameterOperator> = { instant: "last", average: "mean", consumption: "consumption", sum: "consumption", min: "min", max: "max", median: "mean", mode: "mean" };

export function draftOf(w: Floor4Widget, source: Floor4Source | undefined, setting: ElementSetting | undefined): Draft {
  const empty: Draft = { on: false, kind: "cluster", devID: "", sensor: "", clusterID: "", operation: "", parameter: "", parameters: null, image: null, conditions: [], saved: null };
  if (setting?.image) return { ...empty, on: true, kind: "image", image: setting.image.image, conditions: setting.image.conditions };
  if (source?.mode === "sensor") return { ...empty, devID: source.devID, sensor: source.sensor };
  if (source?.mode !== "cluster") return empty;
  const operator = setting?.operator && !setting.operator.inputs.length ? setting.operator : undefined;
  // A cluster saved with no operator of its own is read as its card reads it: energy added up, or the average.
  const own = operator?.operation ?? w.cluster?.read ?? "";
  const operation: Draft["operation"] = own === "consumption" ? "sum" : own;
  const parameter = operator?.parameter ?? (own ? PARAMETER_OF[own] : "");
  const parameters = operator?.parameters ?? null;
  return { ...empty, on: true, clusterID: source.clusterID, operation, parameter, parameters, saved: { clusterID: source.clusterID, name: source.name ?? "", operation, parameter, parameters, operator } };
}

/** What is known of the clusters the rows use: being read, read, not in the account, or why one could not be read. */
export type ClusterState = { state: "reading" } | { state: "ready"; view: ClusterView } | { state: "missing" } | { state: "failed"; why: string };
export type ClusterStates = Record<string, ClusterState>;

const sameNames = (a: string[] | null, b: string[] | null) => a === b || (!!a && !!b && a.length === b.length && a.every((name) => b.includes(name)));
/** Whether the row's cluster is as it was saved. */
export const clusterUnchanged = (d: Draft) => !!d.saved && d.saved.clusterID === d.clusterID && d.saved.operation === d.operation && d.saved.parameter === d.parameter && sameNames(d.saved.parameters, d.parameters);

export const conditionDone = (c: ConditionDraft): c is ImageCondition => !!c.devID && !!c.sensor && !!c.operator && !!c.value.trim() && !!c.image;

export interface RowStatus {
  text: string;
  /** "none": nothing is mapped, and nothing was begun. */
  tone: "none" | "good" | "wait" | "bad";
  /** Something was begun and is not finished: it cannot be saved as it is. */
  open: boolean;
}
const status = (text: string, tone: RowStatus["tone"], open = false): RowStatus => ({ text, tone, open });

const NOT_MAPPED = status("Not mapped", "none");

/** What each field is called where a row's status names it. */
const FIELDS: Record<ClusterPanel, Record<ClusterProblem["field"], string>> = {
  devices: { cluster: "cluster", inputs: "parameter", parameter: "parameter", operator: "operator" },
  outputs: { cluster: "cluster", inputs: "parameter", parameter: "Parameter Operator", operator: "Cluster Operator" },
};

/** Where a row stands. `states`: the clusters read so far. */
export function rowStatus(d: Draft, states: ClusterStates, panel: ClusterPanel = "devices"): RowStatus {
  if (!d.on) return d.devID && d.sensor ? status("Mapped", "good") : d.devID ? status("Select a sensor", "wait", true) : NOT_MAPPED;
  if (d.kind === "image") {
    if (d.conditions.some((c) => !conditionDone(c))) return status("Complete the condition", "wait", true);
    return d.image || d.conditions.length ? status("Mapped", "good") : NOT_MAPPED;
  }
  if (!d.clusterID) return NOT_MAPPED;
  const known = states[d.clusterID];
  // What was saved stays as it is until another one is picked; it does not keep the other rows from being saved.
  if (known?.state === "missing") return status("Cluster missing", "bad", !clusterUnchanged(d));
  const names = FIELDS[panel];
  if (panel === "outputs") {
    if (d.parameters?.length === 0) return status(`Select a ${names.inputs}`, "wait", true);
    if (known?.state === "ready" && pickedView(known.view, d.parameters).gone.length) return status("Parameter missing", "bad", !clusterUnchanged(d));
  }
  if (!d.parameter) return status(`Select a ${names.parameter}`, "wait", true);
  if (!d.operation) return status(panel === "outputs" ? `Select a ${names.operator}` : "Select an operator", "wait", true);
  const problem = problemOf(d, known?.state === "ready" ? known.view : undefined, panel);
  return problem ? status(`Change the ${names[problem.field]}`, "wait", !clusterUnchanged(d)) : status("Mapped", "good");
}

/** Why the row's cluster cannot be worked out as it is picked; null when it can, or while the cluster is not read yet. */
export const problemOf = (d: Draft, view: ClusterView | undefined, panel: ClusterPanel = "devices"): ClusterProblem | null => (view ? clusterProblem(d.parameter, d.operation, pickedView(view, d.parameters), panel) : null);

/** What the row's element is mapped to; undefined: to nothing (or it shows an image). */
export function sourceOfDraft(d: Draft): Floor4Source | undefined {
  if (!d.on) return d.devID && d.sensor ? { mode: "sensor", devID: d.devID, sensor: d.sensor } : undefined;
  return d.kind === "cluster" && d.clusterID ? { mode: "cluster", clusterID: d.clusterID } : undefined;
}

/** The part of the element's settings that is its mapping: the cluster's Operator Parameter and Cluster Operator, or the image. */
export function mappingSetting(d: Draft): Pick<ElementSetting, "operator" | "image"> {
  if (!d.on) return {};
  if (d.kind === "image") {
    const conditions = d.conditions.filter(conditionDone).map((c) => ({ ...c, value: c.value.trim() }));
    return d.image || conditions.length ? { image: { image: d.image, conditions } } : {};
  }
  if (!d.clusterID) return {};
  // A cluster that is not touched is kept exactly as it was saved, so its card reads it as before.
  if (clusterUnchanged(d)) return d.saved!.operator ? { operator: d.saved!.operator } : {};
  return d.operation && d.parameter ? { operator: { inputs: [], operation: d.operation, parameter: d.parameter, ...(d.parameters?.length ? { parameters: d.parameters } : {}) } } : {};
}
