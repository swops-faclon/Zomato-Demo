"use client";

import type { ReactNode } from "react";
import { ICON_BACKGROUNDS, ICON_COLORS, ICON_POSITIONS, ICON_PX, ICON_SIZES, iconColorOf, iconPx, isHexColor, isIconPx, type HexColor, type IconColor, type IconLook, type IconPosition, type IconSize } from "@/services/dashboard/areaIcon";

const hex = (value: string) => value.toUpperCase() as HexColor;
const ring = "focus-within:has-[:focus-visible]:ring-2 focus-within:has-[:focus-visible]:ring-[#2F55D4]/40";
/** The browser's own radio button, over the whole of what stands for it: Tab goes to the choice once, the arrows change it. */
const RADIO = "absolute inset-0 h-full w-full cursor-pointer opacity-0";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="mb-1 text-[12px] font-semibold text-[#40566D]">{label}</p>
      {children}
    </div>
  );
}

/** A choice of a few, side by side. */
function Choice<T extends string>({ testId, label, value, choices, onChange }: { testId: string; label: string; value: T; choices: { id: T; label: string; name: string }[]; onChange: (id: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} data-testid={testId} data-value={value} className="flex rounded-[7px] bg-[#EEF2F7] p-[2px] text-center text-[12px] font-semibold">
      {choices.map((c) => (
        <label key={c.id} title={c.name} className={`relative flex-auto rounded-[5px] px-1.5 py-[4px] ${ring} ${value === c.id ? "bg-white text-[#2F55D4] shadow-[0_1px_2px_rgba(20,28,38,0.18)]" : "text-[#55606C] hover:text-[#192839]"}`}>
          <input type="radio" name={testId} value={c.id} aria-label={c.name} checked={value === c.id} onChange={() => onChange(c.id)} data-testid={`${testId}-${c.id}`} className={RADIO} />
          {c.label}
        </label>
      ))}
    </div>
  );
}

/** The browser's colour picker. */
function OwnColor({ testId, label, value, on, onChange }: { testId: string; label: string; value: string; /** An own colour is picked. */ on: boolean; onChange: (color: HexColor) => void }) {
  return (
    <label className={`flex h-[28px] cursor-pointer items-center gap-1.5 rounded-[6px] border px-1.5 text-[12px] font-semibold ${on ? "border-[#2F55D4] bg-[#F3F6FD] text-[#2F55D4]" : "border-[#CBD2DA] bg-white text-[#40566D]"}`}>
      <input type="color" aria-label={label} data-testid={testId} data-on={on} value={value} onChange={(e) => onChange(hex(e.target.value))} className="h-[18px] w-[22px] cursor-pointer border-0 bg-transparent p-0" />
      Custom
    </label>
  );
}

/** Size, colour, background and position of the icon of a pop-up's card, and whether the card shows it. */
export function IconLookFields({ look, onChange }: { look: IconLook; onChange: (change: Partial<IconLook>) => void }) {
  const { iconSize, iconColor, iconBackground, iconPosition, iconEnabled } = look;
  const own = typeof iconSize === "number";
  return (
    <div className="flex flex-col gap-3">
      <Field label="Icon Size">
        <Choice<IconSize | "custom">
          testId="ip-size"
          label="Icon Size"
          value={own ? "custom" : iconSize}
          choices={[...ICON_SIZES.map((s) => ({ ...s, name: `${s.name}, ${s.px} px` })), { id: "custom", label: "Custom", name: "Custom size in pixels" }]}
          onChange={(id) => onChange({ iconSize: id === "custom" ? iconPx(iconSize) : id })}
        />
        {own ? (
          <label className="mt-1.5 flex items-center gap-2 text-[12px] text-[#40566D]">
            <input type="number" min={ICON_PX.min} max={ICON_PX.max} step={1} aria-label="Icon size in pixels" data-testid="ip-size-px" value={iconSize || ""} onChange={(e) => onChange({ iconSize: Number(e.target.value) })} aria-invalid={!isIconPx(iconSize)} className={`h-[30px] w-[72px] rounded-md border bg-white px-2 text-[12.5px] text-[#1F2933] outline-none focus:border-[#2F55D4] ${isIconPx(iconSize) ? "border-[#CBD2DA]" : "border-[#D92D20]"}`} />
            px, from {ICON_PX.min} to {ICON_PX.max}
          </label>
        ) : null}
      </Field>
      <Field label="Icon Colour">
        <div className="flex flex-wrap items-center gap-1.5">
          <div role="radiogroup" aria-label="Icon Colour" data-testid="ip-color" data-value={iconColor} className="flex flex-wrap items-center gap-1.5">
            {ICON_COLORS.map((c) => (
              <label key={c.id} title={c.label} className={`relative h-[24px] w-[24px] rounded-full border ${ring} ${iconColor === c.id ? "border-white shadow-[0_0_0_2px_#2F55D4]" : "border-[#B4BCC6]"}`} style={{ background: c.hex }}>
                <input type="radio" name="ip-color" value={c.id} aria-label={c.label} checked={iconColor === c.id} onChange={() => onChange({ iconColor: c.id as IconColor })} data-testid={`ip-color-${c.id}`} className={RADIO} />
              </label>
            ))}
          </div>
          <OwnColor testId="ip-color-custom" label="Custom icon colour" value={iconColorOf(iconColor)} on={isHexColor(iconColor)} onChange={(color) => onChange({ iconColor: color })} />
        </div>
      </Field>
      <Field label="Icon Background">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="min-w-[160px] flex-1">
            <Choice testId="ip-background" label="Icon Background" value={isHexColor(iconBackground) ? "" : iconBackground} choices={ICON_BACKGROUNDS as { id: "" | "transparent" | "card"; label: string; name: string }[]} onChange={(id) => id && onChange({ iconBackground: id })} />
          </div>
          <OwnColor testId="ip-background-custom" label="Custom icon background" value={isHexColor(iconBackground) ? iconBackground : "#E4EAFD"} on={isHexColor(iconBackground)} onChange={(color) => onChange({ iconBackground: color })} />
        </div>
      </Field>
      <Field label="Icon Position">
        <select aria-label="Icon Position" data-testid="ip-position" value={iconPosition} onChange={(e) => onChange({ iconPosition: e.target.value as IconPosition })} className="h-[30px] w-full rounded-md border border-[#CBD2DA] bg-white px-2 text-[12.5px] text-[#1F2933] outline-none focus:border-[#2F55D4]">
          {ICON_POSITIONS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
      </Field>
      <label className="flex w-fit cursor-pointer items-center gap-2 text-[12.5px] text-[#1F2933]">
        <input type="checkbox" data-testid="ip-enabled" checked={iconEnabled} onChange={(e) => onChange({ iconEnabled: e.target.checked })} className="h-[15px] w-[15px] cursor-pointer accent-[#2F55D4]" />
        Show the icon on the card
      </label>
    </div>
  );
}
