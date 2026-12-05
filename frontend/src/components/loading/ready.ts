/**
 * Whether the 3D test page has finished its first load. The page marks it
 * once, when it is on screen; the loading screen waits for it. Background
 * refreshes never change it.
 */
let ready = false;
const listeners = new Set<() => void>();

export function markAppReady() {
  if (ready) return;
  ready = true;
  listeners.forEach((listener) => listener());
}

/** The page was left: the next visit waits for it again. */
export function resetAppReady() {
  ready = false;
}

export function subscribeAppReady(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const isAppReady = () => ready;
