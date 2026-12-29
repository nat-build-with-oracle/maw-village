import { useSyncExternalStore } from "react";

/** A setting of the device, followed while the page is open. */
export function useDevice(query: string): boolean {
  return useSyncExternalStore(
    change => { const list = matchMedia(query); list.addEventListener("change", change); return () => list.removeEventListener("change", change); },
    () => matchMedia(query).matches,
  );
}
