/**
 * Tells the other pages of this browser that a floor's saved configuration has changed (its layout,
 * zones, plan picture, data mapping or pop-up settings), so the 3D page shows the change at once and
 * not at its next timed read. The saved configuration on the server is the one source for both pages;
 * this only says "read it again". It carries the floor's number and nothing else: no setting and no
 * reading. Made for any floor: a new floor announces its own number.
 */
const CHANNEL = "bms-floor-config";
const EVENT = "bms-floor-config";

/** Call after a change of the floor's configuration has been saved. */
export function announceFloorChange(floor: number): void {
  if (typeof window === "undefined") return;
  // Other parts of this page.
  window.dispatchEvent(new CustomEvent(EVENT, { detail: floor }));
  // Other tabs and windows of this browser.
  try {
    const channel = new BroadcastChannel(CHANNEL);
    channel.postMessage(floor);
    channel.close();
  } catch {
    // A browser without BroadcastChannel: the other pages follow at their next timed read.
  }
}

/** Runs `listener` each time a change of `floor` is announced. Returns the function that stops it. */
export function onFloorChange(floor: number, listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const here = (e: Event) => {
    if ((e as CustomEvent<number>).detail === floor) listener();
  };
  window.addEventListener(EVENT, here);
  let channel: BroadcastChannel | null = null;
  try {
    channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = (e) => {
      if (e.data === floor) listener();
    };
  } catch {
    channel = null;
  }
  return () => {
    window.removeEventListener(EVENT, here);
    channel?.close();
  };
}
