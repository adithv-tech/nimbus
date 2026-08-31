"use client";

// React binding for the Nimbus runtime store.

import { useSyncExternalStore } from "react";
import { nimbusStore, type NimbusSnapshot } from "@/lib/nimbus/store";

const serverSnapshot: NimbusSnapshot = nimbusStore.getSnapshot();

export function useNimbus() {
  const snapshot = useSyncExternalStore(
    nimbusStore.subscribe,
    nimbusStore.getSnapshot,
    () => serverSnapshot,
  );

  return {
    ...snapshot,
    setController: nimbusStore.setController,
    triggerEvent: nimbusStore.triggerEvent,
    reset: nimbusStore.reset,
  };
}
