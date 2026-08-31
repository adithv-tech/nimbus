// ============================================================================
// Deterministic local island simulation for Nimbus (Phase 2)
// ============================================================================
//
// Pure TypeScript. One `step()` advances the physical model by
// SIM_HOURS_PER_TICK and then runs the active controller. Given the same
// sequence of inputs (controller mode, events, resets) it always produces the
// same output — there is no wall-clock or Math.random() dependence.
// ============================================================================

import {
  BATTERY_CAPACITY_KWH,
  BATTERY_START_KWH,
  DT_SECONDS,
  GENERATION_GLIDE,
  MAX_CHARGE_KW,
  MAX_DISCHARGE_KW,
  SIM_HOURS_PER_TICK,
  SOLAR_NOMINAL_KW,
  WIND_NOMINAL_KW,
  createInitialResources,
} from "./config";
import { createController, type Controller } from "./controllers";
import {
  EVENT_DEFS,
  eventFinished,
  resolveEventEffect,
  type ActiveEvent,
} from "./events";
import { SignalProcessor } from "./signals";
import { headlineFor } from "./explainability";
import type {
  ControllerMode,
  Decision,
  DesalControl,
  EventId,
  IslandResource,
  IslandState,
} from "./types";

/** Small deterministic pseudo-random generator (mulberry32). */
function makeRng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface InternalState {
  tick: number;
  rng: () => number;
  solarKw: number;
  windKw: number;
  batteryKwh: number;
  event: ActiveEvent | null;
  resources: IslandResource[];
  latestDecision: Decision | null;
  latestDesal: DesalControl;
}

export class NimbusSimulation {
  private controllerMode: ControllerMode;
  private controller: Controller;
  private signals = new SignalProcessor();
  private s: InternalState;

  constructor(controllerMode: ControllerMode = "nimbus") {
    this.controllerMode = controllerMode;
    this.controller = createController(controllerMode);
    this.s = NimbusSimulation.freshInternal();
  }

  private static freshInternal(): InternalState {
    return {
      tick: 0,
      rng: makeRng(1337),
      solarKw: SOLAR_NOMINAL_KW,
      windKw: WIND_NOMINAL_KW,
      batteryKwh: BATTERY_START_KWH,
      event: null,
      resources: createInitialResources(),
      latestDecision: null,
      latestDesal: {
        targetNetPowerKw: 0,
        error: 0,
        derivative: 0,
        outputPct: 100,
      },
    };
  }

  /** Restore healthy defaults. Safe to call repeatedly. */
  reset(): void {
    this.s = NimbusSimulation.freshInternal();
    this.signals.reset();
    this.controller.reset();
  }

  getControllerMode(): ControllerMode {
    return this.controllerMode;
  }

  /** Swap the active controller without disturbing the physical model. */
  setControllerMode(mode: ControllerMode): void {
    if (mode === this.controllerMode) return;
    this.controllerMode = mode;
    this.controller = createController(mode);
    this.controller.reset();
  }

  triggerEvent(id: Exclude<EventId, null>): void {
    this.s.event = { def: EVENT_DEFS[id], ticks: 0 };
  }

  clearEvent(): void {
    this.s.event = null;
  }

  activeEventId(): EventId {
    return this.s.event?.def.id ?? null;
  }

  /** Advance the model one tick and return the resulting public snapshot. */
  step(): IslandState {
    const s = this.s;
    s.tick += 1;

    // --- Event curve -------------------------------------------------
    if (s.event) {
      s.event.ticks += 1;
      if (eventFinished(s.event)) s.event = null;
    }
    const effect = resolveEventEffect(s.event);

    // --- Generation targets ----------------------------------------
    const daylight = 0.9 + 0.1 * Math.sin(s.tick / 90);
    // Gentle per-tick noise. Kept small so the filtered velocity / acceleration
    // signals stay meaningful rather than being swamped by gust jitter.
    const solarNoise = 0.96 + s.rng() * 0.08;
    const windGust = 0.84 + s.rng() * 0.32;

    const solarTarget =
      SOLAR_NOMINAL_KW * Math.max(0.05, daylight) * solarNoise * effect.solarFactor;
    const windTarget = WIND_NOMINAL_KW * windGust * effect.windFactor;

    s.solarKw += (solarTarget - s.solarKw) * GENERATION_GLIDE;
    s.windKw += (windTarget - s.windKw) * GENERATION_GLIDE;
    s.solarKw = Math.max(0, s.solarKw);
    s.windKw = Math.max(0, s.windKw);

    const totalGenerationKw = Math.round(s.solarKw + s.windKw);

    // --- Demand (pre-controller, includes event surge) -------------
    const demandOf = (r: IslandResource) =>
      Math.round((r.operatingPct / 100) * r.maxDemandKw) +
      Math.round(effect.demandSurgeKw[r.id]);
    const preDemandKw = s.resources.reduce((sum, r) => sum + demandOf(r), 0);
    const rawBalanceKw = totalGenerationKw - preDemandKw;

    // --- Battery integration -----------------------------------
    let batteryKwh = s.batteryKwh;
    if (rawBalanceKw >= 0) {
      batteryKwh += Math.min(rawBalanceKw, MAX_CHARGE_KW) * SIM_HOURS_PER_TICK;
    } else {
      batteryKwh -= Math.min(-rawBalanceKw, MAX_DISCHARGE_KW) * SIM_HOURS_PER_TICK;
    }
    batteryKwh = Math.max(0, Math.min(BATTERY_CAPACITY_KWH, batteryKwh));
    s.batteryKwh = batteryKwh;
    const batteryPct = (batteryKwh / BATTERY_CAPACITY_KWH) * 100;

    // --- Stability signals (shared across controllers) --------
    const signals = this.signals.update(rawBalanceKw, batteryPct);

    // --- Controller --------------------------------------------
    const result = this.controller.step({
      tick: s.tick,
      netPowerKw: rawBalanceKw,
      filteredNetPowerKw: signals.filteredNetPowerKw,
      batteryPct,
      velocityKwS: signals.velocityKwS,
      accelerationKwS2: signals.accelerationKwS2,
      severity: signals.severity,
      trajectory: signals.trajectory,
      activeEventLabel: s.event?.def.label ?? null,
      resources: s.resources,
    });
    s.resources = result.resources;
    s.latestDesal = result.desal;
    if (result.decision) s.latestDecision = result.decision;

    // --- Final demand (post-controller) + net power --------
    const totalDemandKw = s.resources.reduce((sum, r) => sum + demandOf(r), 0);
    // Fold the event surge into each resource's reported demand for the UI.
    const resourcesOut = s.resources.map((r) => ({
      ...r,
      currentDemandKw:
        Math.round((r.operatingPct / 100) * r.maxDemandKw) +
        Math.round(effect.demandSurgeKw[r.id]),
    }));
    const netPowerKw = totalGenerationKw - totalDemandKw;

    return {
      timestampMs: s.tick * 250,
      tick: s.tick,
      controllerMode: this.controllerMode,
      activeEvent: s.event?.def.id ?? null,
      activeEventLabel: s.event?.def.label ?? null,
      solarKw: Math.round(s.solarKw),
      windKw: Math.round(s.windKw),
      totalGenerationKw,
      batteryKwh: Math.round(batteryKwh),
      batteryCapacityKwh: BATTERY_CAPACITY_KWH,
      batteryPct: Math.round(batteryPct * 10) / 10,
      totalDemandKw: Math.round(totalDemandKw),
      netPowerKw: Math.round(netPowerKw),
      resources: resourcesOut,
      signals,
      desal: s.latestDesal,
      severity: signals.severity,
      trajectory: signals.trajectory,
      latestDecision: s.latestDecision,
    };
  }

  /** Snapshot without advancing (used for the very first render). */
  snapshot(): IslandState {
    const s = this.s;
    const effect = resolveEventEffect(s.event);
    const totalGenerationKw = Math.round(s.solarKw + s.windKw);
    const surgeOf = (r: IslandResource) => Math.round(effect.demandSurgeKw[r.id]);
    const resourcesOut = s.resources.map((r) => ({
      ...r,
      currentDemandKw:
        Math.round((r.operatingPct / 100) * r.maxDemandKw) + surgeOf(r),
    }));
    const totalDemandKw = resourcesOut.reduce(
      (sum, r) => sum + r.currentDemandKw,
      0,
    );
    const batteryPct = (s.batteryKwh / BATTERY_CAPACITY_KWH) * 100;
    const netPowerKw = totalGenerationKw - totalDemandKw;
    const signals = {
      energyBalanceKw: netPowerKw,
      filteredNetPowerKw: netPowerKw,
      velocityKwS: 0,
      accelerationKwS2: 0,
      severity: "stable" as const,
      trajectory: "stable" as const,
      interpretation:
        "Generation is comfortably meeting demand. The battery is charging and all services are running normally.",
    };
    return {
      timestampMs: s.tick * 250,
      tick: s.tick,
      controllerMode: this.controllerMode,
      activeEvent: s.event?.def.id ?? null,
      activeEventLabel: s.event?.def.label ?? null,
      solarKw: Math.round(s.solarKw),
      windKw: Math.round(s.windKw),
      totalGenerationKw,
      batteryKwh: Math.round(s.batteryKwh),
      batteryCapacityKwh: BATTERY_CAPACITY_KWH,
      batteryPct: Math.round(batteryPct * 10) / 10,
      totalDemandKw: Math.round(totalDemandKw),
      netPowerKw: Math.round(netPowerKw),
      resources: resourcesOut,
      signals,
      desal: s.latestDesal,
      severity: "stable",
      trajectory: "stable",
      latestDecision: s.latestDecision,
    };
  }
}

// dtSeconds is exported for any external tooling that wants to reconstruct
// the velocity / acceleration units used by the signal processor.
export { DT_SECONDS, headlineFor };
