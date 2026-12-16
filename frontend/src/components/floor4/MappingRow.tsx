"use client";

import { MappingStatus, TypeTag } from "@/components/editing/MappingWindow";
import type { TimeSelection } from "@/components/dashboard/TimePicker";
import type { Floor4Widget } from "@/services/dashboard/floor4";
import { OWN_PRESETS, type ClusterPanel, type ElementOperator, type ElementPopup, type OwnPreset } from "@/services/dashboard/elementConfig";
import { ClusterOutputFields } from "./ClusterOutputFields";
import { Switch, type DeviceOptions } from "./ElementControls";
import { ClusterFields, DefaultImageField, DirectFields, ImageConditions } from "./MappingFields";
import type { ClusterStates, Draft, RowStatus } from "./mappingDraft";
import { ModeControl } from "./ModeControl";

/** The lists of the signed-in user's IOsense account. */
export type MappingOptions = DeviceOptions & { clusters: { id: string; name: string }[] };

/**
 * An element's time and pop-up while the table is open. `inputs`: several devices and sensors that were saved for a
 * direct mapping by the Cluster Operator switch this table had before: kept as they are until the row's mapping is changed.
 */
export interface Setting {
  global: boolean;
  period: OwnPreset;
  inputs: ElementOperator | null;
  popup: boolean;
}

/** What a press in the row does. */
export interface RowActions {
  onDraft: (change: Partial<Draft> | ((d: Draft) => Partial<Draft>)) => void;
  /** The row's own device or sensor is picked. */
  onDirect: (change: Partial<Draft>) => void;
  onCluster: (clusterID: string) => void;
  onSetting: (change: Partial<Setting>) => void;
  onError: (why: string) => void;
  /** Opens the settings of the unit's own pop-up dashboard. */
  onUnitPopup: () => void;
  /** Opens the setup of the pop-up drawn on a layout image. */
  onPopupSetup: () => void;
}

const link = "cursor-pointer text-left text-[11px] font-semibold leading-[1.3] text-[#2F55D4] outline-none hover:underline focus-visible:underline disabled:cursor-not-allowed disabled:opacity-50";

/**
 * One element of the Edit data mapping table. A Direct row is one line; a Cluster or an Image opens the row for its own
 * fields, and the conditions of an image are drawn under it.
 */
export function MappingRow({ w, tagged, d, st, status, inputs, timed, popup, unitPopup, options, api, panel, clusters, picked, actions }: {
  w: Floor4Widget;
  /** The rows under its heading are of more than one type: each says its own. */
  tagged: boolean;
  d: Draft;
  /** Not there while the settings are read. */
  st: Setting | undefined;
  status: RowStatus;
  inputs: ElementOperator | null;
  /** What the element shows is read over a period. */
  timed: boolean;
  popup: ElementPopup | undefined;
  /** The unit (AHU, CSU, VRV unit, Yoga location) whose pop-up dashboard is set up from this row. */
  unitPopup: string | undefined;
  options: MappingOptions | null;
  api: string;
  panel: ClusterPanel;
  clusters: ClusterStates;
  picked: TimeSelection;
  actions: RowActions;
}) {
  const mode = d.on ? d.kind : "direct";
  const ownPeriod = !!st && !st.global && timed;
  // A row of more than one line stands a little freer.
  const pad = d.on || ownPeriod || st?.popup ? "pb-3 pt-2.5" : "py-[5px]";
  const period = OWN_PRESETS.find((p) => p.id === st?.period)?.label;
  return (
    <>
      <tr data-testid={`f4-row-${w.id}`} data-widget={w.id} data-name={w.name} data-type={w.type} data-mapped={status.tone === "good"} data-mode={mode} data-global={st?.global ?? ""} data-operator={st ? !!inputs : ""} className="border-t border-[#EDF0F4] align-top [tr[data-group]+&]:border-t-transparent">
        <td className={`${pad} pl-6`}>
          <b title={w.name} className="block break-words text-[13px] font-semibold leading-[1.3]">{w.short}</b>
          <div className="flex flex-wrap items-center gap-x-2 text-[11px] leading-[1.3] text-[#77828F]">
            <small className="break-all text-[11px]">ID: {w.id}</small>
            {tagged ? <TypeTag>{w.type}</TypeTag> : null}
            {unitPopup ? (
              <button type="button" data-testid={`f4-popup-${unitPopup}`} aria-haspopup="dialog" disabled={!options} title="The device and sensors of this unit's pop-up dashboard" onClick={actions.onUnitPopup} className={link}>Configure pop-up</button>
            ) : null}
          </div>
        </td>
        <td className={`${pad} pl-3`}>
          <div className="pt-[1.5px]">
            <ModeControl id={w.id} name={w.name} mode={mode} disabled={!options} onMode={(next) => actions.onDraft(next === "direct" ? { on: false } : { on: true, kind: next })} />
          </div>
        </td>
        <td className={`${pad} pl-3`}>
          {d.on && d.kind === "image" ? (
            <DefaultImageField id={w.id} api={api} d={d} onChange={actions.onDraft} onError={actions.onError} />
          ) : d.on && panel === "outputs" ? (
            <ClusterOutputFields id={w.id} api={api} d={d} clusters={options?.clusters ?? null} state={clusters[d.clusterID]} time={!st || st.global ? { global: true, selection: picked } : { global: false, period: st.period }} onCluster={actions.onCluster} onChange={actions.onDraft} />
          ) : d.on ? (
            <ClusterFields id={w.id} d={d} clusters={options?.clusters ?? null} state={clusters[d.clusterID]} onCluster={actions.onCluster} onChange={actions.onDraft} />
          ) : (
            <DirectFields id={w.id} d={d} options={options} onChange={actions.onDirect} />
          )}
        </td>
        <td className={`${pad} pl-3`}>
          <div className="pt-[6.5px]">
            {st ? <Switch testId={`f4-global-${w.id}`} label="Connect to Global Time Picker" title="On: the element reads over the period picked on the page, and follows it. Off: it reads over its own time period." checked={st.global} onChange={(global) => actions.onSetting({ global })} /> : null}
          </div>
          {st && ownPeriod ? (
            <label className="mt-2 block text-[11.5px] leading-[15px] text-[#5B6673]">
              Time period
              <select data-testid={`f4-period-${w.id}`} title={period} value={st.period} onChange={(e) => actions.onSetting({ period: e.target.value as OwnPreset })} className="mt-[2px] block h-[26px] w-full truncate rounded-md border border-[#CBD2DA] bg-white px-1 text-[12px] text-[#1F2933] outline-none focus:border-[#2F55D4]">
                {OWN_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>{p.label}</option>
                ))}
              </select>
            </label>
          ) : null}
        </td>
        <td className={`${pad} pl-3`}>
          <div className="pt-[6.5px]">
            {st ? (
              <Switch
                testId={`f4-element-popup-toggle-${w.id}`}
                label="Configure Pop-up"
                title="On: a press on the element opens a pop-up drawn on a dashboard layout image. Off: it works as before."
                checked={st.popup}
                disabled={!options}
                onChange={(on) => {
                  actions.onSetting({ popup: on });
                  // On: the layout image is asked for at once.
                  if (on) actions.onPopupSetup();
                }}
              />
            ) : null}
          </div>
          {st?.popup ? (
            <button type="button" data-testid={`f4-element-popup-setup-${w.id}`} aria-haspopup="dialog" disabled={!options} onClick={actions.onPopupSetup} className={`${link} mt-1.5 block`}>
              {popup?.image ? `Layout image · ${popup.areas.length} area${popup.areas.length === 1 ? "" : "s"}` : "Upload layout image"}
            </button>
          ) : null}
        </td>
        <td className={`${pad} pl-3 pr-3`}>
          <div className="pt-[8px]">
            <MappingStatus testId={`f4-status-${w.id}`} tone={status.tone}>{status.text}</MappingStatus>
          </div>
          {inputs ? <small data-testid={`f4-operator-summary-${w.id}`} className="mt-0.5 block whitespace-nowrap pl-[14px] text-[11px] text-[#5B6673]">{inputs.inputs.length} input{inputs.inputs.length === 1 ? "" : "s"}</small> : null}
        </td>
      </tr>
      {d.on && d.kind === "image" ? (
        <tr>
          <td />
          <td colSpan={5} className="pb-3.5 pl-3 pr-5">
            <ImageConditions id={w.id} api={api} d={d} options={options} onChange={actions.onDraft} onError={actions.onError} />
          </td>
        </tr>
      ) : null}
    </>
  );
}
