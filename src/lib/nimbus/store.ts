// Client-side runtime store for the Nimbus dashboard.
//
// Wraps NimbusSimulation in a tiny observable store so React can subscribe via
// useSyncExternalStore. Owns the ~250ms tick interval and the bounded trend
// history.

import { HISTORY_LIMIT, TICK_MS } from "./config";
import { NimbusSimulation } from "./simulation";
import type {
  ControllerMode,
  EventId,
  HistoryPoint,
  IslandState,
} from "./types";

export interface NimbusSnapshot {
  state: IslandState;
  history: HistoryPoint[];
  running: boolean;
}

type Listener = () => void;

class NimbusStore {
  private sim = new NimbusSimulation("nimbus");
  private listeners = new Set<Listener>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private snapshot: NimbusSnapshot;

  constructor() {
    this.snapshot = {
      state: this.sim.snapshot(),
      history: [],
      running: false,
    };
  }

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    this.start();
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) this.stop();
    };
  };

  getSnapshot = (): NimbusSnapshot => this.snapshot;

  private emit() {
    for (const l of this.listeners) l();
  }

  private start() {
    if (this.timer !== null) return;
    this.timer = setInterval(this.tick, TICK_MS);
    this.snapshot = { ...this.snapshot, running: true };
    this.emit();
  }

  private stop() {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.snapshot = { ...this.snapshot, running: false };
    this.emit();
  }

  private tick = () => {
    const state = this.sim.step();
    const point: HistoryPoint = {
      timestampMs: state.timestampMs,
      solarKw: state.solarKw,
      windKw: state.windKw,
      generationKw: state.totalGenerationKw,
      demandKw: state.totalDemandKw,
      netPowerKw: state.netPowerKw,
      filteredNetPowerKw: state.signals.filteredNetPowerKw,
      batteryPct: state.batteryPct,
    };
    const history = [...this.snapshot.history, point].slice(-HISTORY_LIMIT);
    this.snapshot = { state, history, running: true };
    this.emit();
  };

  setController = (mode: ControllerMode) => {
    this.sim.setControllerMode(mode);
    this.snapshot = { ...this.snapshot, state: this.sim.snapshot() };
    this.emit();
  };

  triggerEvent = (id: Exclude<EventId, null>) => {
    this.sim.triggerEvent(id);
    this.snapshot = { ...this.snapshot, state: this.sim.snapshot() };
    this.emit();
  };

  reset = () => {
    this.sim.reset();
    this.snapshot = {
      state: this.sim.snapshot(),
      history: [],
      running: this.timer !== null,
    };
    this.emit();
  };
}

/** Singleton — the dashboard is a single island. */
export const nimbusStore = new NimbusStore();
