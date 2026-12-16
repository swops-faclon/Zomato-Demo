"use client";

/** The three ways an element is mapped. */
export type MappingMode = "direct" | "cluster" | "image";
const MODES: { id: MappingMode; label: string; title: string }[] = [
  { id: "direct", label: "Direct", title: "A device and its sensor" },
  { id: "cluster", label: "Cluster", title: "A cluster of the account, with its operators" },
  { id: "image", label: "Image", title: "An image, or images that conditions give" },
];

/**
 * Cluster / Image Mapping of a row: Direct, Cluster or Image. They are radio buttons of the browser, so Tab goes to the
 * row's choice once and the arrow keys change it.
 */
export function ModeControl({ id, name, mode, onMode, disabled }: { id: string; /** The element's name, for a screen reader. */ name: string; mode: MappingMode; onMode: (mode: MappingMode) => void; disabled?: boolean }) {
  return (
    <div role="radiogroup" aria-label={`${name}: Cluster / Image Mapping`} data-testid={`f4-mode-${id}`} data-mode={mode} className={`grid w-full grid-cols-3 rounded-[7px] bg-[#EEF2F7] p-[2px] text-center text-[12px] font-semibold leading-[1.35] ${disabled ? "opacity-50" : ""}`}>
      {MODES.map((m) => (
        <label key={m.id} title={m.title} className={`relative rounded-[5px] py-[4px] focus-within:has-[:focus-visible]:ring-2 focus-within:has-[:focus-visible]:ring-[#2F55D4]/40 ${mode === m.id ? "bg-white text-[#2F55D4] shadow-[0_1px_2px_rgba(20,28,38,0.18)]" : "text-[#55606C] hover:text-[#192839]"}`}>
          <input type="radio" name={`f4-mode-${id}`} value={m.id} checked={mode === m.id} disabled={disabled} onChange={() => onMode(m.id)} data-testid={`f4-mode-${m.id}-${id}`} className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed" />
          {m.label}
        </label>
      ))}
    </div>
  );
}
