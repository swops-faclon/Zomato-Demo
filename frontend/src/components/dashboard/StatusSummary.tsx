/**
 * The small summary at the top right of a status card: how many of its units are ON.
 * Green when all are ON, amber when one or more is OFF, grey when a unit has no usable reading
 * (its state is then not guessed: it is counted as N/A).
 */
export function StatusSummary({ states, testId }: { states: ("on" | "off" | null)[]; testId: string }) {
  if (states.length === 0) return null;
  const on = states.filter((s) => s === "on").length;
  const unknown = states.filter((s) => s === null).length;
  const tone = unknown > 0 ? "bg-[#ECEEF0] text-[#4B5563]" : on === states.length ? "bg-[#E8F7EE] text-[#15803D]" : "bg-[#FEF3C7] text-[#92400E]";
  return (
    <span
      data-testid={testId}
      data-on={on}
      data-total={states.length}
      className={`-my-[0.3em] flex shrink-0 items-center rounded-full px-[0.8em] py-[0.35em] text-[0.75rem] font-semibold leading-none ${tone}`}
    >
      {unknown > 0 ? `${on} ON · ${unknown} N/A` : `${on} of ${states.length} ON`}
    </span>
  );
}

/** The look of a unit's tile: plain grey, or light amber with an outline when the unit is OFF. */
export const tileTone = (status: "on" | "off" | null, live: boolean) =>
  live && status === "off" ? "bg-[#FFFBEB] ring-1 ring-inset ring-[#FCD34D] hover:bg-[#FEF3C7]" : "bg-[#F3F4F5] hover:bg-[#E9EBEE]";
