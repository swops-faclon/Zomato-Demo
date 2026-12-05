/**
 * "Refresh now" for the parts of a page that read their own data (trend pop-ups, UPS pages).
 * A page's refresh button calls requestRefresh(); each part that is on screen reads again with
 * the same request it uses for its timed refresh. Nothing is written anywhere.
 */
const EVENT = "bms:refresh";

export const requestRefresh = () => window.dispatchEvent(new Event(EVENT));

/** Runs `load` on each refresh request; returns the function that stops it. */
export function onRefresh(load: () => void) {
  const run = () => load();
  window.addEventListener(EVENT, run);
  return () => window.removeEventListener(EVENT, run);
}
