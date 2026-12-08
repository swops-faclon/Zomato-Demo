import type { KeyboardEvent } from "react";

/** What makes a box of a card open something when it is pressed or, with the keyboard, entered. Nothing when there is nothing to open. */
export function pressable(open: (() => void) | undefined, label: string) {
  if (!open) return {};
  return {
    role: "button" as const,
    tabIndex: 0,
    "aria-label": label,
    "aria-haspopup": "dialog" as const,
    "data-opens": "true",
    style: { cursor: "pointer" },
    onClick: open,
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      open();
    },
  };
}
