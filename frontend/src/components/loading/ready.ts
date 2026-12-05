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

/**
 * Whether the loading screen has started to leave. The equipment overview
 * (components/overview/BmsOverview.tsx) waits for it, so the two never overlap
 * in time and the overview plays once, straight after the loading screen.
 */
let loaderLeft = false;
const loaderListeners = new Set<() => void>();

export function markLoaderLeft() {
  if (loaderLeft) return;
  loaderLeft = true;
  loaderListeners.forEach((listener) => listener());
}

export function subscribeLoaderLeft(listener: () => void) {
  loaderListeners.add(listener);
  return () => {
    loaderListeners.delete(listener);
  };
}

export const hasLoaderLeft = () => loaderLeft;
