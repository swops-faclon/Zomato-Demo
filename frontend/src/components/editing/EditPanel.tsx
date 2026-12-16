"use client";

import { useEffect, useEffectEvent, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";

/**
 * What every edit panel of the dashboards shares, so a panel is closed only on purpose and nothing typed in it is lost
 * without a question. A panel (of any floor or location, now or later) uses `useEditPanel` for its close and Escape,
 * draws `question` in its overlay and `EditClose` at the top right of its header. Its overlay has no press handler: a
 * press outside the panel does nothing.
 */

/** The open panels, by the number each one got when it was first drawn: a panel over another one has the higher number. */
const open = new Set<number>();
let drawn = 0;
const nextNumber = () => ++drawn;

/** What is used here of the browser's Navigation API (TypeScript does not list it yet). Without it, Back is not held. */
type NavigateEvent = Event & { navigationType?: "push" | "replace" | "reload" | "traverse" };
const navigationOf = (w: Window) => (w as Window & { navigation?: EventTarget }).navigation;

/**
 * Holds the page while a panel is open. The browser's Back and Forward do not take the panel away (`onBack` runs
 * instead), and the browser asks before the tab is closed or loaded again while something is not saved. Only the panel
 * on top acts. Links and saves of the app itself are not held.
 */
export function usePanelGuard({ dirty, onEscape, onBack }: { /** Something in the panel is not saved. */ dirty: boolean; onEscape?: () => void; onBack: () => void }) {
  const [number] = useState(nextNumber);
  const onTop = () => Math.max(...open) === number;
  const pressed = useEffectEvent((e: KeyboardEvent) => {
    if (e.key !== "Escape" || !onEscape || !onTop()) return;
    // One press closes one panel, not the panel under it too.
    e.stopImmediatePropagation();
    onEscape();
  });
  const leaving = useEffectEvent((e: NavigateEvent) => {
    if (e.navigationType !== "traverse" || !e.cancelable || e.defaultPrevented || !onTop()) return;
    e.preventDefault();
    onBack();
  });

  useEffect(() => {
    open.add(number);
    const onKey = (e: KeyboardEvent) => pressed(e);
    const onNavigate = (e: Event) => leaving(e);
    const navigation = navigationOf(window);
    document.addEventListener("keydown", onKey);
    navigation?.addEventListener("navigate", onNavigate);
    return () => {
      open.delete(number);
      document.removeEventListener("keydown", onKey);
      navigation?.removeEventListener("navigate", onNavigate);
    };
  }, [number]);

  useEffect(() => {
    if (!dirty) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [dirty]);
}

/**
 * The close of an edit panel. `close` is for its ✕ and its Cancel (Escape uses it too): it closes the panel at once
 * when nothing is changed, asks first when something is, and waits while the panel saves. `question` is that question,
 * to be drawn in the panel's overlay.
 */
export function useEditPanel({ dirty, busy = false, onSave, onClose, onEscape }: {
  /** Something in the panel is not saved. */
  dirty: boolean;
  /** The panel is saving: it cannot be closed now. */
  busy?: boolean;
  /** The panel's own save. It closes the panel when it is done, or leaves it open with its own message. */
  onSave: () => unknown;
  onClose: () => void;
  /** What Escape ends first, inside the panel (a boundary being drawn). Returns true when there was something. */
  onEscape?: () => boolean;
}): { close: () => void; question: ReactNode } {
  const [asking, setAsking] = useState(false);
  const close = () => {
    if (busy) return;
    if (dirty) setAsking(true);
    else onClose();
  };
  usePanelGuard({
    dirty,
    onEscape: () => {
      if (asking) setAsking(false);
      else if (!onEscape?.()) close();
    },
    onBack: () => {
      if (dirty && !busy) setAsking(true);
    },
  });
  const question = asking ? (
    <UnsavedQuestion
      onContinue={() => setAsking(false)}
      onDiscard={onClose}
      onSave={() => {
        setAsking(false);
        void onSave();
      }}
    />
  ) : null;
  return { close, question };
}

const plain = "cursor-pointer rounded border border-[#CFD3D8] bg-white px-3.5 py-1.5 text-[14px] font-semibold hover:bg-[#F3F4F5]";

/** Asked when a panel with unsaved changes is closed. It starts on "Continue editing", which loses nothing. */
function UnsavedQuestion({ onSave, onDiscard, onContinue }: { onSave: () => void; onDiscard: () => void; onContinue: () => void }) {
  const box = useRef<HTMLElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const before = document.activeElement;
    first.current?.focus({ preventScroll: true });
    // Back to the field that was being edited.
    return () => {
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
    };
  }, []);
  // Tab stays on the three answers.
  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (e.key !== "Tab") return;
    const answers = [...(box.current?.querySelectorAll("button") ?? [])];
    const at = answers.indexOf(document.activeElement as HTMLButtonElement);
    e.preventDefault();
    answers[(at + (e.shiftKey ? answers.length - 1 : 1)) % answers.length]?.focus();
  };
  return (
    <div data-testid="unsaved-overlay" className="fixed inset-0 z-[80] flex items-center justify-center bg-[#141C26]/45 p-4">
      <section ref={box} role="alertdialog" aria-modal="true" aria-labelledby="unsaved-title" aria-describedby="unsaved-text" data-testid="unsaved-question" onKeyDown={onKeyDown} className="w-full max-w-[480px] overflow-hidden rounded-[10px] bg-white text-[#2B2B2B] shadow-2xl">
        <div className="px-5 py-4">
          <h2 id="unsaved-title" className="text-[17px] font-semibold leading-tight">Unsaved changes</h2>
          <p id="unsaved-text" className="mt-1.5 text-[14px] leading-relaxed text-[#646465]">Your changes are not saved yet. Do you want to save them, discard them or continue editing?</p>
        </div>
        <footer className="flex flex-wrap items-center justify-end gap-3 border-t border-[#E5E5E5] px-5 py-3">
          <button ref={first} type="button" data-testid="unsaved-continue" onClick={onContinue} className={`${plain} mr-auto text-[#2B2B2B]`}>Continue editing</button>
          <button type="button" data-testid="unsaved-discard" onClick={onDiscard} className={`${plain} text-[#B42318]`}>Discard changes</button>
          <button type="button" data-testid="unsaved-save" onClick={onSave} className="cursor-pointer rounded border border-[#1F2933] bg-[#1F2933] px-3.5 py-1.5 text-[14px] font-semibold text-white hover:bg-[#111827]">Save changes</button>
        </footer>
      </section>
    </div>
  );
}

/**
 * The ✕ of an edit panel. `corner`: kept in the top right corner of a header whose content can go on to a second line
 * (the header is `relative` and leaves the room with `pr-[64px]`); else it is the last item of the header's line.
 * `drawn`: the ✕ as the Edit data mapping window draws it.
 */
export function EditClose({ testId, onClose, disabled, corner, drawn, className = "" }: { testId: string; onClose: () => void; disabled?: boolean; corner?: boolean; drawn?: boolean; className?: string }) {
  return (
    <button
      type="button"
      aria-label="Close"
      title="Close"
      data-testid={testId}
      onClick={onClose}
      disabled={disabled}
      className={`${drawn ? "absolute right-[20px] top-[20px] rounded-[6px]" : corner ? "absolute right-5 top-4 rounded" : `shrink-0 rounded ${className}`} flex h-[32px] w-[32px] cursor-pointer items-center justify-center border border-[#CFD3D8] bg-white text-[16px] font-semibold leading-none text-[#2B2B2B] hover:bg-[#F3F4F5] disabled:cursor-not-allowed disabled:opacity-50`}
    >
      {drawn ? (
        <svg viewBox="0 0 12 12" aria-hidden="true" className="h-[12px] w-[12px]" fill="none" stroke="#1F2933" strokeWidth={1.7} strokeLinecap="round">
          <path d="M1.5 1.5l9 9M10.5 1.5l-9 9" />
        </svg>
      ) : (
        "✕"
      )}
    </button>
  );
}
