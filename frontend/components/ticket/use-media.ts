"use client";

import { useCallback, useSyncExternalStore } from "react";

/** A media query as state. The server renders the `false` branch and hydration corrects it. */
export function useMedia(query: string): boolean {
  const subscribe = useCallback((notify: () => void) => {
    const list = window.matchMedia?.(query);
    list?.addEventListener("change", notify);
    return () => list?.removeEventListener("change", notify);
  }, [query]);
  return useSyncExternalStore(subscribe, () => window.matchMedia?.(query).matches ?? false, () => false);
}

/** True on phones, where joined tickets stack and their perforation turns sideways. */
export const useSmall = () => useMedia("(max-width: 760px)");
