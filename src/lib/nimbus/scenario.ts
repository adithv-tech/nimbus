// ============================================================================
// Deterministic scenarios + headless scenario engine
// ============================================================================
//
// A ScenarioConfig fully describes one disturbance run: starting battery,
// renewable availability, baseline demand, and a single event (type, severity,
// duration, extra demand spike, recovery speed). Given the same config the
// ScenarioEngine always produces byte-identical telemetry — there is no
// wall-clock, no setInterval, no Math.random().
//
// The engine reuses the exact same controllers, signal processor and event
// definitions as the live dashboard, so evaluation behaviour matches what an
// operator sees on screen. Only the physical inputs are parameterised.
// ============================================================================

import {
  BATTERY_CAPACITY_KWH,
  GENERATION_GLIDE,
  MAX_CHARGE_KW,
  MAX_DISCHARGE_KW,
  SIM_HOURS_PER_TICK,
  SOLAR_NOMINAL_KW,
  WIND_NOMINAL_KW,
  TICK_MS,
  createInitialResources,
} from "./config";
import { createController, type Controller } from "./controllers";
import { EVENT_DEFS } from "./events";
import { SignalProcessor } from "./signals";
import { clamp, makeRng, pick, randInt, randRange, type Rng } from "./rng";
import type {
  ControllerMode,
  EventId,
  IslandResource,
  ResourceId,
  ResourceState,
} from "./types";

export type EventType = Exclude<EventId, null>;

export const EVENT_TYPES: EventType[] = [
  "storm",
  "cloud_cover",
  "wind_drop",
  "tourist_surge",
  "water_emergency",
  "compound_crisis",
];

// --- ScenarioConfig -------------------------------------------------------

export interface ScenarioConfig {
  scenarioId: string;
  randomSeed: number;
  /** Battery charge at t=0, percent 0-100. */
  initialBatteryPct: number;
  /** Multiplier on nominal solar generation (weather / season). */
  solarAvailability: number;
  /** Multiplier on nominal wind generation. */
  windAvailability: number;
  /** Per-resource baseline demand multiplier (island load profile). */
  baselineDemand: Record<ResourceId, number>;
  eventType: EventType;
  /** Scales the event's generation hit and demand surge (1 = as defined). */
  eventSeverity: number;
  /** Hold-phase length of the event, in ticks. */
  eventDurationTicks: number;
  /** Extra demand (kW) added across flexible loads while the event holds. */
  demandSpikeKw: number;
  /** Scales the event's ease-out phase — higher = slower recovery. */
  recoverySpeed: number;
  /** Tick at which the event begins (fixed warm-up window before it). */
  eventStartTick: number;
  /** Total ticks simulated for this scenario. */
  totalDurationTicks: number;
  /** Milliseconds of real time one tick represents. */
  timestepMs: number;
}

/**
 * Build a fully-specified, valid ScenarioConfig from a single integer seed.
 * Every derived value is range-checked so the simulation can never be handed
 * an invalid input.
 */
export function generateScenario(seed: number, index = 0): ScenarioConfig {
  const rng = makeRng(seed >>> 0);

  const eventType = pick(rng, EVENT_TYPES);
  const def = EVENT_DEFS[eventType];

  const initialBatteryPct = clamp(Math.round(randRange(rng, 52, 90)), 1, 99);
  const solarAvailability = clamp(randRange(rng, 0.68, 1.12), 0.05, 1.5);
  const windAvailability = clamp(randRange(rng, 0.6, 1.15), 0.05, 1.5);

  const baselineDemand: Record<ResourceId, number> = {
    hospital: 1,
    desalination: clamp(randRange(rng, 0.96, 1.08), 0.5, 1.5),
    residential: clamp(randRange(rng, 0.94, 1.09), 0.5, 1.5),
    resort: clamp(randRange(rng, 0.9, 1.12), 0.4, 1.6),
  };

  const eventSeverity = clamp(randRange(rng, 0.8, 1.4), 0.2, 2);
  const eventDurationTicks = clamp(randInt(rng, 80, 190), 10, 400);
  // Skew the extra demand spike toward the low end so most scenarios are
  // moderate and a minority are severe.
  const demandSpikeKw = Math.round(rng() * rng() * 720);
  const recoverySpeed = clamp(randRange(rng, 0.8, 1.4), 0.3, 2);

  const eventStartTick = 40;
  const easeTicks = Math.round(def.phase.easeTicks * recoverySpeed);
  const totalDurationTicks =
    eventStartTick + def.phase.rampTicks + eventDurationTicks + easeTicks + 240;

  return {
    scenarioId: `scn-${String(index + 1).padStart(3, "0")}-${seed >>> 0}`,
    randomSeed: seed >>> 0,
    initialBatteryPct,
    solarAvailability,
    windAvailability,
    baselineDemand,
    eventType,
    eventSeverity,
    eventDurationTicks,
    demandSpikeKw,
    recoverySpeed,
    eventStartTick,
    totalDurationTicks,
    timestepMs: TICK_MS,
  };
}

/** Validate a config — returns the list of problems (empty = valid). */
export function validateScenario(c: ScenarioConfig): string[] {
  const problems: string[] = [];
  const inRange = (n: number, lo: number, hi: number, name: string) => {
    if (!Number.isFinite(n) || n < lo || n > hi) {
      problems.push(`${name}=${n} out of [${lo}, ${hi}]`);
    }
  };
  inRange(c.initialBatteryPct, 0, 100, "initialBatteryPct");
  inRange(c.solarAvailability, 0, 3, "solarAvailability");
  inRange(c.windAvailability, 0, 3, "windAvailability");
  inRange(c.eventSeverity, 0, 3, "eventSeverity");
  inRange(c.eventDurationTicks, 1, 2000, "eventDurationTicks");
  inRange(c.demandSpikeKw, 0, 5000, "demandSpikeKw");
  inRange(c.recoverySpeed, 0, 3, "recoverySpeed");
  inRange(c.totalDurationTicks, 10, 20000, "totalDurationTicks");
  inRange(c.timestepMs, 1, 60000, "timestepMs");
  for (const id of Object.keys(c.baselineDemand) as ResourceId[]) {
    inRange(c.baselineDemand[id], 0, 3, `baselineDemand.${id}`);
  }
  if (!EVENT_TYPES.includes(c.eventType)) {
    problems.push(`eventType=${c.eventType} is not a known event`);
  }
  return problems;
}

// --- Telemetry ---------------------------------------------------------

export interface ResourceTelemetry {
  id: ResourceId;
  operatingPct: number;
  state: ResourceState;
  /** Actual demand this tick (kW), after control + event surge. */
  demandKw: number;
  /** Demand this resource would draw at 100% for this scenario (kW). */
  baselineKw: number;
}

export interface TickTelemetry {
  tick: number;
  timeMs: number;
  batteryPct: number;
  totalGenerationKw: number;
  totalDemandKw: number;
  netPowerKw: number;
  filteredNetPowerKw: number;
  velocityKwS: number;
  severity: string;
  trajectory: string;
  eventActive: boolean;
  desalOutputPct: number;
  resources: ResourceTelemetry[];
}

// --- Engine ----------------------------------------------------------

interface EventEffect {
  solarFactor: number;
  windFactor: number;
  surge: Record<ResourceId, number>;
  active: boolean;
}

const NO_SURGE: Record<ResourceId, number> = {
  hospital: 0,
  desalination: 0,
  residential: 0,
  resort: 0,
};

export class ScenarioEngine {
  private readonly config: ScenarioConfig;
  private readonly controller: Controller;
  private readonly signals = new SignalProcessor();
  private readonly rng: Rng;
  private solarKw: number;
  private windKw: number;
  private batteryKwh: number;
  private resources: IslandResource[];
  private tick = 0;

  constructor(config: ScenarioConfig, mode: ControllerMode) {
    this.config = config;
    this.controller = createController(mode);
    // Physics-noise stream is derived from the scenario seed only, so all three
    // controllers experience an identical disturbance sequence.
    this.rng = makeRng((config.randomSeed ^ 0x9e3779b9) >>> 0);
    this.solarKw = SOLAR_NOMINAL_KW * config.solarAvailability;
    this.windKw = WIND_NOMINAL_KW * config.windAvailability;
    this.batteryKwh =
      (clamp(config.initialBatteryPct, 0, 100) / 100) * BATTERY_CAPACITY_KWH;
    this.resources = createInitialResources();
  }

  /** Tick at which the event curve has fully returned to baseline. */
  eventEndTick(): number {
    const def = EVENT_DEFS[this.config.eventType];
    return (
      this.config.eventStartTick +
      def.phase.rampTicks +
      this.config.eventDurationTicks +
      Math.round(def.phase.easeTicks * this.config.recoverySpeed)
    );
  }

  private eventEffect(tick: number): EventEffect {
    const c = this.config;
    const def = EVENT_DEFS[c.eventType];
    const et = tick - c.eventStartTick;
    if (et <= 0) {
      return { solarFactor: 1, windFactor: 1, surge: { ...NO_SURGE }, active: false };
    }
    const ramp = def.phase.rampTicks;
    const hold = c.eventDurationTicks;
    const ease = Math.max(1, Math.round(def.phase.easeTicks * c.recoverySpeed));

    let k: number;
    if (et < ramp) k = et / ramp;
    else if (et < ramp + hold) k = 1;
    else if (et < ramp + hold + ease) k = 1 - (et - ramp - hold) / ease;
    else k = 0;

    const sev = c.eventSeverity;
    // Severity can push the generation hit past the nominal peak, but never
    // below zero output.
    const genK = Math.min(1.5, k * sev);
    const solarFactor = Math.max(0.02, 1 + (def.solarFactor - 1) * genK);
    const windFactor = Math.max(0.02, 1 + (def.windFactor - 1) * genK);

    const surge: Record<ResourceId, number> = { ...NO_SURGE };
    for (const [id, kw] of Object.entries(def.demandSurgeKw)) {
      surge[id as ResourceId] = (kw ?? 0) * k * sev;
    }
    surge.resort += c.demandSpikeKw * 0.5 * k;
    surge.residential += c.demandSpikeKw * 0.5 * k;

    return { solarFactor, windFactor, surge, active: k > 0.001 };
  }

  private demandOf(r: IslandResource, eff: EventEffect): number {
    const base = this.config.baselineDemand[r.id] ?? 1;
    return (
      Math.round((r.operatingPct / 100) * r.maxDemandKw * base) +
      Math.round(eff.surge[r.id])
    );
  }

  private baselineOf(r: IslandResource): number {
    const base = this.config.baselineDemand[r.id] ?? 1;
    return Math.round(r.maxDemandKw * base);
  }

  step(): TickTelemetry {
    this.tick += 1;
    const c = this.config;
    const eff = this.eventEffect(this.tick);

    // --- Generation targets (same shape as the live simulation) ----------
    const daylight = 0.9 + 0.1 * Math.sin(this.tick / 90);
    const solarNoise = 0.96 + this.rng() * 0.08;
    const windGust = 0.84 + this.rng() * 0.32;

    const solarTarget =
      SOLAR_NOMINAL_KW *
      c.solarAvailability *
      Math.max(0.05, daylight) *
      solarNoise *
      eff.solarFactor;
    const windTarget =
      WIND_NOMINAL_KW * c.windAvailability * windGust * eff.windFactor;

    this.solarKw += (solarTarget - this.solarKw) * GENERATION_GLIDE;
    this.windKw += (windTarget - this.windKw) * GENERATION_GLIDE;
    this.solarKw = Math.max(0, this.solarKw);
    this.windKw = Math.max(0, this.windKw);

    const totalGenerationKw = Math.round(this.solarKw + this.windKw);

    // --- Pre-controller demand + raw balance -----------------------------
    const preDemandKw = this.resources.reduce(
      (sum, r) => sum + this.demandOf(r, eff),
      0,
    );
    const rawBalanceKw = totalGenerationKw - preDemandKw;

    // --- Battery integration -------------------------------------------
    if (rawBalanceKw >= 0) {
      this.batteryKwh +=
        Math.min(rawBalanceKw, MAX_CHARGE_KW) * SIM_HOURS_PER_TICK;
    } else {
      this.batteryKwh -=
        Math.min(-rawBalanceKw, MAX_DISCHARGE_KW) * SIM_HOURS_PER_TICK;
    }
    this.batteryKwh = clamp(this.batteryKwh, 0, BATTERY_CAPACITY_KWH);
    const batteryPct = (this.batteryKwh / BATTERY_CAPACITY_KWH) * 100;

    // --- Shared stability signals -------------------------------------
    const signals = this.signals.update(rawBalanceKw, batteryPct);

    // --- Controller -------------------------------------------------
    const result = this.controller.step({
      tick: this.tick,
      netPowerKw: rawBalanceKw,
      filteredNetPowerKw: signals.filteredNetPowerKw,
      batteryPct,
      velocityKwS: signals.velocityKwS,
      accelerationKwS2: signals.accelerationKwS2,
      severity: signals.severity,
      trajectory: signals.trajectory,
      activeEventLabel: eff.active ? EVENT_DEFS[c.eventType].label : null,
      resources: this.resources,
    });
    this.resources = result.resources;

    // --- Post-controller demand + net power -------------------------
    const postDemandKw = this.resources.reduce(
      (sum, r) => sum + this.demandOf(r, eff),
      0,
    );
    const netPowerKw = totalGenerationKw - postDemandKw;

    return {
      tick: this.tick,
      timeMs: this.tick * c.timestepMs,
      batteryPct: Math.round(batteryPct * 100) / 100,
      totalGenerationKw,
      totalDemandKw: Math.round(postDemandKw),
      netPowerKw: Math.round(netPowerKw),
      filteredNetPowerKw: signals.filteredNetPowerKw,
      velocityKwS: signals.velocityKwS,
      severity: signals.severity,
      trajectory: signals.trajectory,
      eventActive: eff.active,
      desalOutputPct: result.desal.outputPct,
      resources: this.resources.map((r) => ({
        id: r.id,
        operatingPct: Math.round(r.operatingPct * 100) / 100,
        state: r.state,
        demandKw: this.demandOf(r, eff),
        baselineKw: this.baselineOf(r),
      })),
    };
  }

  /** Run the full scenario and return every tick of telemetry. */
  run(): TickTelemetry[] {
    const out: TickTelemetry[] = [];
    for (let i = 0; i < this.config.totalDurationTicks; i += 1) {
      out.push(this.step());
    }
    return out;
  }
}
