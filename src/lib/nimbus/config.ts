// ============================================================================
// Nimbus simulation configuration
// ============================================================================
//
// Every numeric value in the PROTOTYPE-TUNABLE PARAMETERS block below is a
// deliberately hand-tuned knob for this demo. None of them are derived from a
// real grid model — they exist so the simulation is legible and dramatic within
// a few seconds of wall-clock time. Treat them as free variables when
// experimenting; nothing here is load-bearing physics.
// ============================================================================

import type { Criticality, IslandResource, ResourceId } from "./types";

// --- Engine cadence ---------------------------------------------------------

export const TICK_MS = 250;

/** Real seconds represented by one tick — used for kW/s and kW/s² signals. */
export const DT_SECONDS = TICK_MS / 1000;

/** Simulated hours advanced per tick (battery integration). */
export const SIM_HOURS_PER_TICK = 0.012;

/** History points retained for the live chart (~1 min at 250ms). */
export const HISTORY_LIMIT = 240;

// --- Battery --------------------------------------------------------------

export const BATTERY_CAPACITY_KWH = 4000;
export const BATTERY_START_KWH = 3000;
export const MAX_CHARGE_KW = 900;
export const MAX_DISCHARGE_KW = 1200;

// --- Nominal generation -------------------------------------------------

// Sized so the healthy steady state is a *modest* surplus (~+700 kW) — enough
// to recharge the battery, small enough that events genuinely stress the grid
// and the three controllers visibly diverge.
export const SOLAR_NOMINAL_KW = 4200;
export const WIND_NOMINAL_KW = 2300;

/** How quickly generation eases toward its target each tick (0-1). */
export const GENERATION_GLIDE = 0.08;

// ============================================================================
// PROTOTYPE-TUNABLE PARAMETERS
// ============================================================================

export const TUNABLES = {
  // --- Signal filtering (Nimbus early-warning) --------------------------
  /** EMA weight for the filtered energy balance. Lower = smoother/slower. */
  netPowerEmaAlpha: 0.12,
  /** EMA weight applied to the raw velocity estimate. */
  velocityEmaAlpha: 0.15,
  /** EMA weight applied to the raw acceleration estimate. */
  accelerationEmaAlpha: 0.12,

  // --- Severity classification (shared by all controllers) -----------
  severity: {
    batteryWatchPct: 55,
    batteryWarningPct: 35,
    batteryCriticalPct: 18,
    filteredNetWatchKw: -40,
    filteredNetWarningKw: -260,
    filteredNetCriticalKw: -650,
  },

  // --- Trajectory classification (kW/s of filtered balance) ----------
  // Tuned to the noise floor of the filtered balance: ordinary gust drift sits
  // around ±70 kW/s, a real event onset is several hundred kW/s.
  trajectory: {
    improvingVelocityKwS: 70,
    deterioratingVelocityKwS: -110,
    criticalVelocityKwS: -300,
  },

  // --- Naive controller (battery percentage only) --------------------
  naive: {
    /** Below this battery %, shed/reduce the resort. */
    resortSheddingPct: 30,
    /** Below this battery %, reduce residential. */
    residentialReducePct: 20,
    /** Operating levels the naive controller snaps to (no glide). */
    resortReducedPct: 20,
    residentialReducedPct: 55,
    /** Battery must climb back above this before naive restores. */
    restoreAbovePct: 45,
  },

  // --- Reactive controller (battery % + net power + hysteresis) ------
  reactive: {
    resortReducePct: 40,
    resortReducedTargetPct: 30,
    residentialReducePct: 26,
    residentialReducedTargetPct: 55,
    /** Net power (kW) below which the reactive controller treats it as a deficit. */
    deficitNetKw: -80,
    /** Battery delta over the hysteresis window that counts as "declining". */
    decliningDeltaPct: -0.4,
    /** Net power must exceed this AND battery must be climbing before restoring. */
    restoreNetKw: 120,
    restoreAbovePct: 42,
    /** Per-tick operating-% change (smoother than naive, blunter than Nimbus). */
    glidePct: 14,
    /** Hysteresis window length, in ticks. */
    windowTicks: 12,
  },

  // --- Nimbus controller ---------------------------------------------
  nimbus: {
    /** Per-tick operating-% change for smooth transitions. */
    glidePct: 8,
    /** Escalate one extra tier early when the trajectory is this bad. */
    actEarlyOnTrajectory: ["deteriorating", "critical"] as const,
    /** Battery thresholds for the escalation ladder. */
    tier: {
      trimResortPct: 50,
      shedResortPct: 34,
      trimResidentialPct: 22,
      // desalination is owned by the PD loop, not a battery threshold
    },
    /** Net-power thresholds for the escalation ladder (filtered kW). */
    tierNet: {
      trimResortKw: -60,
      shedResortKw: -300,
      trimResidentialKw: -600,
    },
    trimResortTargetPct: 45,
    trimResidentialTargetPct: 55,
  },

  // --- PD-style desalination control --------------------------------
  desal: {
    /** Desired steady-state net power (kW). Slight surplus keeps battery topped. */
    targetNetPowerKw: 40,
    /** Proportional gain: output % shed per kW of error. */
    kp: 0.045,
    /** Derivative gain: damping on the rate of change of the same error. */
    kd: 0.02,
    /** Never throttle below this — water production must continue. */
    minOutputPct: 45,
    maxOutputPct: 100,
    /** Per-tick clamp on desalination output change (prevents 100→0 jumps). */
    maxStepPct: 6,
  },

  // --- Hysteresis & restoration ------------------------------------
  restoration: {
    /** Ticks a resource waits in cooldown before restoration can begin. */
    cooldownTicks: 16,
    /** Consecutive ticks of healthy conditions required before restoring. */
    sustainedRecoveryTicks: 20,
    /** Filtered net power (kW) that counts as "healthy" for recovery. */
    healthyNetKw: 120,
    /** Battery % that counts as "healthy" for recovery. */
    healthyBatteryPct: 45,
    /** Per-tick operating-% increase while restoring (gradual, staggered). */
    restoreGlidePct: 4,
    /** A downstream resource only starts restoring once the upstream one is here. */
    staggerAbovePct: 88,
  },
} as const;

// ============================================================================
// Island resources
// ============================================================================

export interface ResourceConfig {
  id: ResourceId;
  label: string;
  criticality: Criticality;
  maxDemandKw: number;
  minimumOperatingPct: number;
  throttleable: boolean;
  shedCapable: boolean;
}

export const RESOURCE_CONFIG: ResourceConfig[] = [
  {
    id: "hospital",
    label: "Hospital",
    criticality: "vital",
    maxDemandKw: 620,
    minimumOperatingPct: 100,
    throttleable: false,
    shedCapable: false,
  },
  {
    id: "desalination",
    label: "Desalination Plant",
    criticality: "essential",
    maxDemandKw: 1500,
    minimumOperatingPct: 45,
    throttleable: true,
    shedCapable: false,
  },
  {
    id: "residential",
    label: "Residential Grid",
    criticality: "flexible",
    maxDemandKw: 1800,
    minimumOperatingPct: 40,
    throttleable: true,
    shedCapable: false,
  },
  {
    id: "resort",
    label: "Resort District",
    criticality: "discretionary",
    maxDemandKw: 1100,
    minimumOperatingPct: 0,
    throttleable: true,
    shedCapable: true,
  },
];

/** Build a fresh set of resources, all at 100% healthy operation. */
export function createInitialResources(): IslandResource[] {
  return RESOURCE_CONFIG.map((c) => ({
    id: c.id,
    label: c.label,
    criticality: c.criticality,
    maxDemandKw: c.maxDemandKw,
    minimumOperatingPct: c.minimumOperatingPct,
    operatingPct: 100,
    currentDemandKw: c.maxDemandKw,
    state: c.id === "hospital" ? "protected" : "normal",
    throttleable: c.throttleable,
    shedCapable: c.shedCapable,
  }));
}
