"use client";

import { useState } from "react";

/**
 * A demonstration Automation widget. It is static: it reads no device or
 * sensor, calls nothing, and its switch only changes its own picture on this
 * screen. Nothing is sent to IOsense or to any equipment.
 */
export function AutomationWidget({ setPoint = 22, readOnly = false }: { /** The unit's set point as edited on the page's VRV card; the Action shows it. */ setPoint?: number; /** No switch (a person who may not edit the floor). */ readOnly?: boolean }) {
  const [enabled, setEnabled] = useState(true);
  const rows = [
    ["Trigger", "Every day, 09:00"],
    ["Action", `Set temperature to ${setPoint} °C`],
    ["Ends", "Every day, 18:00"],
  ];
  return (
    <section data-testid="unit-automation" data-demo="true" data-set-point={setPoint} className="rounded-md border border-[#E0E0E0] bg-white p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <h3 className="text-[16px] font-semibold leading-none text-[#2B2B2B]">Automation</h3>
          <span className="rounded bg-[#F3F4F5] px-1.5 py-0.5 text-[12px] leading-none text-[#646465]">Demo</span>
        </div>
        {readOnly ? null : <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label="Automation schedule (demo, not connected)"
          data-testid="unit-automation-switch"
          onClick={() => setEnabled((on) => !on)}
          className={`relative h-[20px] w-[36px] shrink-0 cursor-pointer rounded-full outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#2E3B4B]/40 ${enabled ? "bg-[#00A251]" : "bg-[#B8BDBB]"}`}
        >
          <span className={`absolute top-[2px] h-[16px] w-[16px] rounded-full bg-white transition-[left] ${enabled ? "left-[18px]" : "left-[2px]"}`} />
        </button>}
      </div>
      <dl className="grid gap-2 sm:grid-cols-3">
        {rows.map(([name, text]) => (
          <div key={name} className="flex min-w-0 flex-col gap-1.5 rounded bg-[#F3F4F5] px-3 py-2">
            <dt className="text-[13px] leading-none text-[#646465]">{name}</dt>
            <dd className="truncate text-[14px] font-semibold leading-none text-[#2B2B2B]">{text}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-[12px] leading-none text-[#646465]">Sample schedule for demonstration. It is not connected to the unit.</p>
    </section>
  );
}
