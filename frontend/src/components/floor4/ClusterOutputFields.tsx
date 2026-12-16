"use client";

import { LATEST_OPERATOR, PANELS, PARAMETER_OPERATORS, pickedView, type Operation, type ParameterOperator } from "@/services/dashboard/elementConfig";
import { Field, Warning } from "./MappingFields";
import { ClusterOutputsBox, type OutputsTime } from "./ClusterOutputsBox";
import { clusterUnchanged, problemOf, type ClusterState, type Draft } from "./mappingDraft";
import { ParameterSelect } from "./ParameterSelect";
import { SearchSelect } from "./SearchSelect";

const { parameterOperator, operators } = PANELS.outputs;

/**
 * Cluster, on a floor whose location has the calculation panel: a cluster of the signed-in account, the parameters of it
 * that are used (by name: its devices and sensors come with the cluster and no ID is asked for), the Parameter Operator
 * that works out each of them, and the Cluster Operator that combines these outputs. The outputs and the final figure are
 * shown before the mapping is saved, for the element's own time period or the page's.
 */
export function ClusterOutputFields({ id, api, d, clusters, state, time, onCluster, onChange }: { id: string; api: string; d: Draft; clusters: { id: string; name: string }[] | null; state: ClusterState | undefined; time: OutputsTime; onCluster: (clusterID: string) => void; onChange: (change: Partial<Draft>) => void }) {
  const missing = state?.state === "missing";
  const view = state?.state === "ready" ? state.view : undefined;
  const savedName = d.saved?.clusterID === d.clusterID ? d.saved.name : "";
  const problem = problemOf(d, view, "outputs");
  const gone = view ? pickedView(view, d.parameters).gone : [];
  const closed = !d.clusterID || missing;
  const names = d.parameters ?? view?.parameters.map((p) => p.name) ?? [];
  const ready = !!view && !gone.length && !problem && names.length > 0;
  return (
    <div data-testid={`f4-cluster-panel-${id}`} data-cluster-state={d.clusterID ? (state?.state ?? "") : ""} data-panel="outputs">
      <div className="grid grid-cols-2 items-start gap-2">
        <Field label="Cluster">
          <SearchSelect look="table" testId={`f4-clu-${id}`} label="Cluster" placeholder="Select Cluster" choices={(clusters ?? []).map((c) => ({ value: c.id, label: c.name }))} value={d.clusterID} missing={clusters ? `${savedName || "Saved cluster"} (not available)` : savedName || "Reading…"} bad={missing || problem?.field === "cluster"} onChange={onCluster} disabled={!clusters} />
        </Field>
        <Field label="Parameter">
          <ParameterSelect testId={`f4-param-${id}`} choices={view?.parameters ?? []} value={d.parameters} onChange={(parameters) => onChange({ parameters })} reading={state?.state === "reading"} bad={gone.length > 0 || problem?.field === "inputs"} disabled={closed || !view} />
        </Field>
        <Field label={parameterOperator}>
          <SearchSelect look="table" testId={`f4-clupar-${id}`} label={parameterOperator} placeholder="Select Operator" short choices={PARAMETER_OPERATORS.map((o) => ({ value: o.id, label: o.label }))} value={d.parameter} bad={problem?.field === "parameter"} onChange={(next) => onChange({ parameter: next as ParameterOperator })} disabled={closed} />
        </Field>
        <Field label="Cluster Operator">
          <SearchSelect look="table" testId={`f4-cluop-${id}`} label="Cluster Operator" placeholder="Select Operator" short choices={operators.map((o) => ({ value: o.id, label: o.label }))} value={d.operation} missing={LATEST_OPERATOR.label} bad={problem?.field === "operator"} onChange={(next) => onChange({ operation: next as Operation })} disabled={closed} />
        </Field>
      </div>
      {missing ? (
        <Warning testId={`f4-cluster-warning-${id}`}>The saved cluster is no longer in this account. Select another cluster. Nothing is chosen for you.</Warning>
      ) : state?.state === "failed" ? (
        <Warning testId={`f4-cluster-warning-${id}`}>{state.why}</Warning>
      ) : gone.length ? (
        <Warning testId={`f4-cluster-warning-${id}`}>{`No longer in this cluster: ${gone.join(", ")}. Select the parameter again.`}</Warning>
      ) : problem ? (
        <Warning testId={`f4-cluster-warning-${id}`}>{problem.text}</Warning>
      ) : ready && d.parameter && d.operation && d.operation !== "instant" ? (
        <ClusterOutputsBox id={id} api={api} clusterID={d.clusterID} parameters={names} parameter={d.parameter} operation={d.operation} time={time} startOpen={!clusterUnchanged(d)} />
      ) : d.clusterID && view ? (
        <p className="mt-2 text-[12px] leading-snug text-[#646465]">The {parameterOperator} works out each parameter over the time period. The Cluster Operator then combines these outputs into the final one.</p>
      ) : null}
    </div>
  );
}
