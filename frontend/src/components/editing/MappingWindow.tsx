"use client";

import type { ReactNode } from "react";
import { EditClose } from "./EditPanel";

/**
 * The one layout of the "Edit data mapping" window, for every floor of every location: the title with the count and the
 * ✕, the tabs with the search, the table under headings of the cards, and the footer with Save. A floor's own table
 * (Floor4Edit for the floors with a layout, Floor5Edit for the Gurgaon 5th floor) is drawn inside it and gives only its
 * rows and fields; a floor added later has the same window with nothing to do for it.
 *
 * Its sizes are those of the chosen design, in px. The dashboard's own spaces grow and shrink with the screen (globals.css);
 * in here they do not: SIZES gives the spaces and the corners of the window, and of the lists opened in it, their px.
 */
export const SIZES = "[--radius-lg:8px] [--radius-md:6px] [--spacing:4px] [text-rendering:geometricPrecision]";
/** The scroll bar of the table, slim, beside the rows and not over them. */
export const MAPPING_SCROLL = "min-h-0 flex-1 overflow-auto [&::-webkit-scrollbar-corner]:bg-white [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:border-[3px] [&::-webkit-scrollbar-thumb]:border-solid [&::-webkit-scrollbar-thumb]:border-transparent [&::-webkit-scrollbar-thumb]:bg-[#B4BCC6] [&::-webkit-scrollbar-thumb]:bg-clip-padding [&::-webkit-scrollbar]:h-[14px] [&::-webkit-scrollbar]:w-[14px]";

export function MappingWindow({ testId, saveId, data, title, about, count, tabs, search, tools, error, note, cancel = "Cancel", onClose, saving, save, over, children }: {
  /** The window's parts are called by it: "f4-edit" has "f4-edit-panel", "f4-edit-close", … */
  testId: string;
  saveId: string;
  /** What the tests and other scripts read of the window. */
  data?: Record<`data-${string}`, string | number | boolean>;
  title: string;
  about: string;
  /** `good`: something is mapped. */
  count?: { text: string; good?: boolean };
  tabs: { id: string; label: string; on: boolean; onPick?: () => void }[];
  search?: { value: string; onChange: (text: string) => void; label: string };
  /** More buttons beside the search. */
  tools?: ReactNode;
  error: string;
  note: string;
  cancel?: string;
  onClose: () => void;
  saving: boolean;
  /** None: there is nothing to save here. */
  save?: { onSave: () => void; ready: boolean };
  /** The windows and the question that are drawn over this one. */
  over?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#141C26]/45 p-[16px]" data-testid={`${testId}-overlay`}>
      <section role="dialog" aria-modal="true" aria-labelledby={`${testId}-title`} data-testid={`${testId}-panel`} {...data} className={`${SIZES} flex max-h-full w-full max-w-[1180px] flex-col overflow-hidden rounded-[12px] bg-white text-[13px] leading-[1.35] text-[#1F2933] shadow-2xl`}>
        <header className="relative shrink-0 border-b border-[#DFE4EA] pt-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pb-2.5 pl-6 pr-[68px]">
            <div className="min-w-0">
              <h2 id={`${testId}-title`} className="text-[18px] font-[650] leading-[1.25] text-[#192839]">{title}</h2>
              <p className="mt-px text-[12.5px] text-[#5B6673]">{about}</p>
            </div>
            {count ? <span data-testid={`${testId}-count`} className={`ml-auto shrink-0 rounded-full px-3 py-1 text-[12px] font-semibold ${count.good ? "bg-[#E8F7EE] text-[#15803D]" : "bg-[#EEF2F7] text-[#40566D]"}`}>{count.text}</span> : null}
          </div>
          <div className="flex flex-wrap items-end gap-x-2 pl-6 pr-5">
            <div role="tablist" aria-label="What to show" className="flex shrink-0 gap-6">
              {tabs.map((t) => (
                <button key={t.id} type="button" role="tab" aria-selected={t.on} data-testid={`${testId}-tab-${t.id}`} onClick={t.onPick} className={`-mb-px border-b-2 pb-[11px] pt-2.5 text-[13.5px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-[#2F55D4]/30 ${t.onPick ? "cursor-pointer" : "cursor-default"} ${t.on ? "border-[#2F55D4] text-[#2F55D4]" : "border-transparent text-[#40566D] hover:text-[#192839]"}`}>
                  {t.label}
                </button>
              ))}
            </div>
            {search || tools ? (
              <div className="mb-2 ml-auto flex min-w-0 flex-wrap items-center gap-2">
                {search ? (
                  <label className="flex h-[32px] w-[248px] items-center gap-2 rounded-md border border-[#CFD3D8] bg-white px-2.5 focus-within:border-[#2F55D4]">
                    <svg viewBox="0 0 14 14" aria-hidden="true" className="h-[14px] w-[14px] shrink-0 text-[#66717E]" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round">
                      <path d="M10.3 6a4.3 4.3 0 1 1-8.6 0 4.3 4.3 0 0 1 8.6 0Z M9.3 9.3l3.2 3.2" />
                    </svg>
                    <input type="search" value={search.value} onChange={(e) => search.onChange(e.target.value)} placeholder={`${search.label}…`} aria-label={search.label} data-testid={`${testId}-filter`} className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-[#66717E]" />
                  </label>
                ) : null}
                {tools}
              </div>
            ) : null}
          </div>
          <EditClose testId={`${testId}-close`} onClose={onClose} disabled={saving} corner drawn />
        </header>
        {children}
        <footer className="flex shrink-0 flex-wrap items-center gap-2.5 border-t border-[#DFE4EA] bg-white py-[11px] pl-6 pr-5 text-[12.5px] text-[#5B6673]">
          {error ? <p role="alert" data-testid={`${testId}-error`} className="min-w-0 flex-1 text-[#B42318]">{error}</p> : <p className="min-w-0 flex-1">{note}</p>}
          <button type="button" data-testid={`${testId}-cancel`} onClick={onClose} className="cursor-pointer rounded-md border border-[#CFD3D8] bg-white px-4 py-[7px] text-[13.5px] font-semibold text-[#1F2933] hover:bg-[#F3F4F5]">{cancel}</button>
          {save ? (
            <button type="button" data-testid={saveId} disabled={!save.ready || saving} onClick={save.onSave} className="cursor-pointer rounded-md border border-[#1F2933] bg-[#1F2933] px-4 py-[7px] text-[13.5px] font-semibold text-white hover:bg-[#111827] disabled:cursor-not-allowed disabled:opacity-50">
              {saving ? "Saving…" : "Save mapping"}
            </button>
          ) : null}
        </footer>
      </section>
      {over}
    </div>
  );
}

/** The column names of the table: they stay at the top while it scrolls, so no row repeats them. */
export function MappingHead({ children }: { children: ReactNode }) {
  return (
    <thead className="sticky top-0 z-10 bg-white text-left align-bottom text-[11.5px] leading-[1.3] text-[#5B6673] shadow-[inset_0_-1px_0_#DFE4EA]">
      <tr>{children}</tr>
    </thead>
  );
}

/** The heading over the rows of one card. `tag`: what kind of element all of them are. */
export function GroupRow({ title, tag, columns }: { title: string; tag?: string; columns: number }) {
  return (
    <tr data-group={title} className="bg-[#F3F6FA]">
      <th scope="colgroup" colSpan={columns} className="px-6 py-[7px] text-left text-[12.5px] font-[650] leading-[1.35] text-[#192839]">
        {title}
        {tag ? <TypeTag className="ml-2">{tag}</TypeTag> : null}
      </th>
    </tr>
  );
}

export const TypeTag = ({ children, className = "" }: { children: ReactNode; className?: string }) => <span className={`inline-block whitespace-nowrap rounded-[4px] bg-[#E4EAFD] px-1.5 py-px text-[11px] font-semibold text-[#2F55D4] ${className}`}>{children}</span>;

/** "none": nothing is mapped, and nothing was begun. "wait": begun and not finished. */
export type MappingTone = "none" | "good" | "wait" | "bad";
const TONES: Record<MappingTone, { text: string; dot: string }> = {
  none: { text: "text-[#5B6673]", dot: "border-[#9AA5B1]" },
  good: { text: "text-[#15803D]", dot: "border-[#15803D] bg-[#15803D]" },
  wait: { text: "text-[#92400E]", dot: "border-[#E0A021] bg-[#E0A021]" },
  bad: { text: "text-[#B42318]", dot: "border-[#D92D20] bg-[#D92D20]" },
};
/** Where a row stands: a dot and words, so it is never told by the colour alone. */
export function MappingStatus({ testId, tone, children }: { testId?: string; tone: MappingTone; children: ReactNode }) {
  return (
    <span data-testid={testId} data-tone={tone} className={`flex items-start gap-1.5 text-[12px] font-semibold leading-[15px] ${TONES[tone].text}`}>
      <span aria-hidden="true" className={`mt-[3.5px] h-[8px] w-[8px] shrink-0 rounded-full border-[1.5px] ${TONES[tone].dot}`} />
      {children}
    </span>
  );
}

/** The rows under their headings, in the order the headings first come; a heading with no row left (a search) is not drawn. */
export function groupsOf<T>(rows: T[], groupOf: (row: T) => string): { title: string; rows: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const row of rows) groups.set(groupOf(row), [...(groups.get(groupOf(row)) ?? []), row]);
  return [...groups].map(([title, own]) => ({ title, rows: own }));
}
