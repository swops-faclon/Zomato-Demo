/**
 * What a row of the EDIT table holds while the table is open, and what it is saved as. An element is mapped in one of
 * three ways: a device and sensor (Enable Cluster / Image Mapping off), a parameter of a cluster, or an image.
 */
import type { Floor4Source, Floor4Widget } from "@/services/dashboard/floor4";
import { ALL_PARAMETERS, sumProblem, type ClusterView, type ElementOperator, type ElementSetting, type ImageCondition, type Operation } from "@/services/dashboard/elementConfig";

/** A condition of an image being filled in: what is not picked yet is empty. */
export type ConditionDraft = Omit<ImageCondition, "operator"> & { operator: ImageCondition["operator"] | "" };

export interface Draft {
  /** Enable Cluster / Image Mapping. */
  on: boolean;
  kind: "cluster" | "image";
  /** Direct mapping. */
  devID: string;
  sensor: string;
  /** Cluster. `parameter`: a sensor of the cluster, or ALL_PARAMETERS. */
  clusterID: string;
  operation: Operation | "";
  parameter: string;
  /** Image. */
  image: string | null;
  conditions: ConditionDraft[];
  /** The cluster as it was saved, with the operator it is shown with and the one that is kept while nothing of it is changed. */
  saved: { clusterID: string; name: string; operation: Operation | ""; parameter: string; operator: ElementOperator | undefined } | null;
}

export function draftOf(w: Floor4Widget, source: Floor4Source | undefined, setting: ElementSetting | undefined): Draft {
  const empty: Draft = { on: false, kind: "cluster", devID: "", sensor: "", clusterID: "", operation: "", parameter: "", image: null, conditions: [], saved: null };
  if (setting?.image) return { ...empty, on: true, kind: "image", image: setting.image.image, conditions: setting.image.conditions };
  if (source?.mode === "sensor") return { ...empty, devID: source.devID, sensor: source.sensor };
  if (source?.mode !== "cluster") return empty;
  const operator = setting?.operator && !setting.operator.inputs.length ? setting.operator : undefined;
  // A cluster saved with no operator of its own is read as its card reads it: energy added up, or the average.
  const own = operator?.operation ?? w.cluster?.read ?? "";
  const operation: Draft["operation"] = own === "consumption" ? "sum" : own;
  const parameter = operator?.parameter ?? (operation ? ALL_PARAMETERS : "");
  return { ...empty, on: true, clusterID: source.clusterID, operation, parameter, saved: { clusterID: source.clusterID, name: source.name ?? "", operation, parameter, operator } };
}

/** What is known of the clusters the rows use: being read, read, not in the account, or why one could not be read. */
export type ClusterState = { state: "reading" } | { state: "ready"; view: ClusterView } | { state: "missing" } | { state: "failed"; why: string };
export type ClusterStates = Record<string, ClusterState>;

/** Whether the row's cluster is as it was saved. */
export const clusterUnchanged = (d: Draft) => !!d.saved && d.saved.clusterID === d.clusterID && d.saved.operation === d.operation && d.saved.parameter === d.parameter;

/** The parameter a row shows: "all" of a cluster that has one parameter is that parameter. */
export function parameterOf(d: Draft, view: ClusterView | undefined) {
  if (!view) return undefined;
  if (d.parameter === ALL_PARAMETERS) return view.parameters.length === 1 ? view.parameters[0] : undefined;
  return view.parameters.find((p) => p.sensor === d.parameter);
}

export const conditionDone = (c: ConditionDraft): c is ImageCondition => !!c.devID && !!c.sensor && !!c.operator && !!c.value.trim() && !!c.image;

export interface RowStatus {
  text: string;
  tone: "good" | "wait" | "bad";
  /** Something was begun and is not finished: it cannot be saved as it is. */
  open: boolean;
}
const status = (text: string, tone: RowStatus["tone"], open = false): RowStatus => ({ text, tone, open });

/** Where a row stands. `states`: the clusters read so far. */
export function rowStatus(d: Draft, states: ClusterStates): RowStatus {
  if (!d.on) return d.devID && d.sensor ? status("Mapped", "good") : d.devID ? status("Select a sensor", "wait", true) : status("Not mapped", "wait");
  if (d.kind === "image") {
    if (d.conditions.some((c) => !conditionDone(c))) return status("Complete the condition", "wait", true);
    return d.image || d.conditions.length ? status("Mapped", "good") : status("Not mapped", "wait");
  }
  if (!d.clusterID) return status("Not mapped", "wait");
  const known = states[d.clusterID];
  // What was saved stays as it is until another one is picked; it does not keep the other rows from being saved.
  if (known?.state === "missing") return status("Cluster missing", "bad", !clusterUnchanged(d));
  if (!d.parameter) return status("Select a parameter", "wait", true);
  if (!d.operation) return status("Select an operator", "wait", true);
  if (known?.state === "ready") {
    const parameter = parameterOf(d, known.view);
    if (!parameter && (d.parameter !== ALL_PARAMETERS || !known.view.parameters.length)) return status("Parameter missing", "bad", !clusterUnchanged(d));
    if (d.operation === "sum" && clusterSumProblem(d, known.view)) return status("Change the operator", "wait", !clusterUnchanged(d));
  }
  return status("Mapped", "good");
}

/** Why Sum cannot be used for the row's parameter; "" when it can. */
export function clusterSumProblem(d: Draft, view: ClusterView | undefined): string {
  if (d.operation !== "sum" || !view) return "";
  return sumProblem((parameterOf(d, view) ?? (d.parameter === ALL_PARAMETERS ? view.parameters.find((p) => p.unit) : undefined))?.unit);
}

/** What the row's element is mapped to; undefined: to nothing (or it shows an image). */
export function sourceOfDraft(d: Draft): Floor4Source | undefined {
  if (!d.on) return d.devID && d.sensor ? { mode: "sensor", devID: d.devID, sensor: d.sensor } : undefined;
  return d.kind === "cluster" && d.clusterID ? { mode: "cluster", clusterID: d.clusterID } : undefined;
}

/** The part of the element's settings that is its mapping: the cluster's operator and parameter, or the image. */
export function mappingSetting(d: Draft): Pick<ElementSetting, "operator" | "image"> {
  if (!d.on) return {};
  if (d.kind === "image") {
    const conditions = d.conditions.filter(conditionDone).map((c) => ({ ...c, value: c.value.trim() }));
    return d.image || conditions.length ? { image: { image: d.image, conditions } } : {};
  }
  if (!d.clusterID) return {};
  // A cluster that is not touched is kept exactly as it was saved, so its card reads it as before.
  if (clusterUnchanged(d)) return d.saved!.operator ? { operator: d.saved!.operator } : {};
  return d.operation && d.parameter ? { operator: { inputs: [], operation: d.operation, parameter: d.parameter } } : {};
}
