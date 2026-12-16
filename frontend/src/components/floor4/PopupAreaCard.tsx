"use client";

import { MappingStatus, SIZES } from "@/components/editing/MappingWindow";
import { AreaIconMark } from "@/components/icons/AreaIconMark";
import { iconLabel } from "@/services/dashboard/areaIcon";
import { OPERATOR_INPUTS_MAX, POPUP_LABEL_MAX, type ClusterPanel } from "@/services/dashboard/elementConfig";
import type { AreaDraft } from "./areaDraft";
import { ClusterOutputFields } from "./ClusterOutputFields";
import type { OutputsTime } from "./ClusterOutputsBox";
import { InputRows, OperationsBlock } from "./ElementControls";
import type { ClusterStates, Draft, RowStatus } from "./mappingDraft";
import { ClusterFields, DefaultImageField, ImageConditions } from "./MappingFields";
import type { MappingOptions } from "./MappingRow";
import { ModeControl } from "./ModeControl";

/**
 * One area of a pop-up in Configure Pop-up: its name, and what it shows: Direct, Cluster or Image, chosen and filled in
 * with the fields of the EDIT table. Direct can have several inputs, worked out by an operation. Beside the name is its
 * Icon, which opens the icon selector.
 */
export function PopupAreaCard({ n, area, element, api, options, clusters, panel, time, status, selected, removable, onSelect, onChange, onMap, onIcon, onCluster, onRemove, onError }: {
  /** Its number on the image. */
  n: number;
  area: AreaDraft;
  /** The element the pop-up is of. */
  element: string;
  api: string;
  options: MappingOptions;
  clusters: ClusterStates;
  panel: ClusterPanel;
  /** The time the element reads over: its areas are read over the same. */
  time: OutputsTime;
  status: RowStatus;
  selected: boolean;
  removable: boolean;
  onSelect: () => void;
  onChange: (change: Partial<AreaDraft>) => void;
  onMap: (change: Partial<Draft> | ((d: Draft) => Partial<Draft>)) => void;
  /** Its Icon was pressed. */
  onIcon: () => void;
  onCluster: (clusterID: string) => void;
  onRemove: () => void;
  onError: (why: string) => void;
}) {
  const { id, direct, map } = area;
  const mode = map.on ? map.kind : "direct";
  const cluster = { id, d: map, clusters: options.clusters, state: clusters[map.clusterID], onCluster, onChange: onMap };
  const image = { id, element, api, d: map, onChange: onMap, onError };
  return (
    <div data-testid={`pe-area-${id}`} data-mapped={status.tone !== "none"} data-mode={mode} onClick={onSelect} className={`rounded border px-2.5 py-2 ${selected ? "border-[#2F55D4] bg-[#F3F6FD]" : "border-[#E3E8EF] bg-white"}`}>
      <div className="flex items-center gap-2">
        <span className="rounded bg-[#1F2933] px-1.5 text-[11px] font-bold text-white">{n}</span>
        <input value={area.label} maxLength={POPUP_LABEL_MAX} aria-label={`Name of area ${n}`} data-testid={`pe-label-${id}`} onChange={(e) => onChange({ label: e.target.value })} className="min-w-0 flex-1 rounded border border-[#CFD3D8] px-2 py-1 text-[13px] outline-none focus:border-[#2F55D4]" />
        <button type="button" aria-label={`Icon of area ${n}: ${area.icon ? iconLabel(area.icon) : "none"}`} title={area.icon ? `Icon: ${iconLabel(area.icon)}${area.iconEnabled ? "" : " (not shown)"}` : "Select an icon for this card"} data-testid={`pe-icon-${id}`} data-icon={area.icon ?? ""} onClick={onIcon} className={`flex shrink-0 cursor-pointer items-center gap-1 self-stretch rounded border px-1.5 text-[11.5px] leading-none font-semibold ${area.icon ? "border-[#CFD3D8] bg-[#F3F6FA] text-[#40566D] hover:bg-[#E9EDF3]" : "border-dashed border-[#9DB0D8] bg-white text-[#2F55D4] hover:bg-[#F3F6FD]"}`}>
          {area.icon ? <span className={`flex ${area.iconEnabled ? "" : "opacity-40"}`}><AreaIconMark icon={area} px={14} /></span> : "+"}
          Icon
        </button>
        {removable ? <button type="button" aria-label={`Take area ${n} away`} data-testid={`pe-remove-${id}`} onClick={(e) => { e.stopPropagation(); onRemove(); }} className="cursor-pointer rounded px-1.5 py-0.5 text-[13px] text-[#646465] hover:bg-[#F3F4F5]">✕</button> : null}
      </div>
      <div className={`${SIZES} mt-2 text-[13px] leading-[1.35]`}>
        <div className="flex items-center gap-3">
          <div className="w-[178px] shrink-0">
            <ModeControl id={id} name={area.label} mode={mode} onMode={(next) => onMap(next === "direct" ? { on: false } : { on: true, kind: next })} />
          </div>
          {mode === "direct" && !direct ? (
            <button type="button" data-testid={`pe-map-${id}`} onClick={() => onChange({ direct: { inputs: [{ devID: "", sensor: "" }], operation: "instant" } })} className="cursor-pointer rounded border border-dashed border-[#9DB0D8] bg-white px-2 py-0.5 text-[11.5px] font-semibold text-[#2F55D4] hover:bg-[#F3F6FD]">
              + Map data to this area
            </button>
          ) : (
            <MappingStatus testId={`pe-status-${id}`} tone={status.tone}>{status.text}</MappingStatus>
          )}
        </div>
        {mode === "cluster" ? (
          <div className="mt-2">{panel === "outputs" ? <ClusterOutputFields {...cluster} element={element} api={api} time={time} /> : <ClusterFields {...cluster} />}</div>
        ) : mode === "image" ? (
          <div className="mt-2 flex flex-col gap-2">
            <DefaultImageField {...image} />
            <ImageConditions {...image} options={options} narrow />
          </div>
        ) : direct ? (
          <div className="mt-2">
            <InputRows testId={`pe-in-${id}`} inputs={direct.inputs} onChange={(inputs) => onChange({ direct: inputs.length ? { ...direct, inputs } : null })} options={options} max={OPERATOR_INPUTS_MAX} />
            <OperationsBlock testId={`pe-op-${id}`} value={direct.operation} onChange={(operation) => onChange({ direct: { ...direct, operation } })} />
          </div>
        ) : null}
      </div>
    </div>
  );
}
