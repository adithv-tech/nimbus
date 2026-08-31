// Shared domain types for the Nimbus island energy-management simulation.

export type ControllerMode = "naive" | "reactive" | "nimbus";

export type ResourceId = "hospital" | "desalination" | "residential" | "resort";

/**
 * Lifecycle of a controllable load.
 *   normal → shed/reduced → cooldown → restoring → normal
 */
export type ResourceState =
  | "protected"
  | "normal"
  | "throttled"
  | "reduced"
  | "shed"
  | "cooldown"
  | "restoring";

export type Severity = "stable" | "watch" | "warning" | "critical";

export type Trajectory = "stable" | "improving" | "deteriorating" | "critical";

export type Criticality = "vital" | "essential" | "flexible" | "discretionary";

export type EventId =
  | "storm"
  | "cloud_cover"
  | "wind_drop"
  | "tourist_surge"
  | "water_emergency"
  | "compound_crisis"
  | null;

/** A single controllable load on the island grid. */
export interface IslandResource {
  id: ResourceId;
  label: string;
  criticality: Criticality;
  /** Nameplate demand when operating at 100%. */
  maxDemandKw: number;
  /** Floor the controller must never drop below (percent, 0-100). */
  minimumOperatingPct: number;
  /** Current operating level, 0-100. */
  operatingPct: number;
  /** Instantaneous demand after applying operatingPct (plus any event surge). */
  currentDemandKw: number;
  state: ResourceState;
  throttleable: boolean;
  shedCapable: boolean;
}

/** One controller decision, with a plain-English rationale. */
export interface Decision {
  action: string;
  reasonCode: string;
  explanation: string;
  expectedOutcome: string;
  severity: Severity;
  trajectory: Trajectory;
  /** Resource held at full output no matter what. */
  protectedResource: string;
  /** Resource that was reduced / throttled / shed by this decision, if any. */
  reducedResource: string | null;
  /** Per-resource operating-level changes applied by this decision. */
  resourceUpdates: Array<{
    id: ResourceId;
    fromPct: number;
    toPct: number;
    state: ResourceState;
  }>;
}

/** Early-warning signal block, shared across controllers for fair comparison. */
export interface StabilitySignals {
  /** Raw instantaneous generation − demand (kW). */
  energyBalanceKw: number;
  /** EMA-filtered energy balance (kW). */
  filteredNetPowerKw: number;
  /** First derivative of the filtered balance (kW/s). */
  velocityKwS: number;
  /** Second derivative of the filtered balance (kW/s²). */
  accelerationKwS2: number;
  severity: Severity;
  trajectory: Trajectory;
  /** Plain-English reading of the signal block. */
  interpretation: string;
}

/** PD desalination controller telemetry. */
export interface DesalControl {
  targetNetPowerKw: number;
  error: number;
  derivative: number;
  outputPct: number;
}

/** Full snapshot of the island at a single tick. */
export interface IslandState {
  timestampMs: number;
  tick: number;
  controllerMode: ControllerMode;
  activeEvent: EventId;
  activeEventLabel: string | null;

  solarKw: number;
  windKw: number;
  totalGenerationKw: number;

  batteryKwh: number;
  batteryCapacityKwh: number;
  batteryPct: number;

  totalDemandKw: number;
  netPowerKw: number;

  resources: IslandResource[];

  signals: StabilitySignals;
  desal: DesalControl;

  severity: Severity;
  trajectory: Trajectory;
  latestDecision: Decision | null;
}

/** A single point retained for the dashboard trend chart. */
export interface HistoryPoint {
  timestampMs: number;
  solarKw: number;
  windKw: number;
  generationKw: number;
  demandKw: number;
  netPowerKw: number;
  filteredNetPowerKw: number;
  batteryPct: number;
}
