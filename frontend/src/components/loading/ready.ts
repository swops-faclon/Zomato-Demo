/**
 * Whether the dashboard has finished its first load. The dashboard marks it
 * once, when it is on screen; the loading screen waits for it. Background
 * refreshes never change it, so the loading screen cannot come back.
 */
let ready = false;
const listeners = new Set<() => void>();

export function markAppReady() {
  if (ready) return;
  ready = true;
  listeners.forEach((listener) => listener());
}

export function subscribeAppReady(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const isAppReady = () => ready;
