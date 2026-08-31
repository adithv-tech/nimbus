// ============================================================================
// Real metrics computed from actual scenario telemetry
// ============================================================================
//
// Nothing here is hardcoded or fabricated. Every number is derived from the
// per-tick telemetry produced by ScenarioEngine. The prototype Nimbus Score is
// a configurable weighted blend of these metrics — see DEFAULT_WEIGHTS and the
// disclaimer text at the bottom of this file.
// ============================================================================

import { SIM_HOURS_PER_TICK } from "./config";
import { clamp } from "./rng";
import type { TickTelemetry } from "./scenario";
import type { ResourceId } from "./types";

const HEALTHY_NET_KW = 120;
const HEALTHY_BATTERY_PCT = 45;
const FLEXIBLE: ResourceId[] = ["resort", "residential", "desalination"];
const SHED_LOAD_RESOURCES: ResourceId[] = ["resort", "residential"];
const CURTAILED_STATES = new Set(["reduced", "shed", "throttled"]);
const SUSTAINED_RECOVERY_TICKS = 16;

export interface ScoreWeights {
  criticalUptime: number;
  waterAvailability: number;
  minBattery: number;
  loadShed: number;
  sheddingEvents: number;
  recoveryTime: number;
  instability: number;
}

/** Configurable weights for the prototype score. Sum ≈ 1.0. */
export const DEFAULT_WEIGHTS: ScoreWeights = {
  criticalUptime: 0.3,
  waterAvailability: 0.15,
  minBattery: 0.12,
  loadShed: 0.12,
  sheddingEvents: 0.07,
  recoveryTime: 0.12,
  instability: 0.12,
};

/** Reference scales used to normalise "lower is better" metrics to 0-1. */
export const SCORE_REFERENCES = {
  loadShedKwh: 900,
  sheddingEvents: 14,
  recoverySec: 55,
  instability: 500,
} as const;

/** Points deducted per critical-service interruption. */
export const CRITICAL_INTERRUPTION_PENALTY = 45;

export interface ScoreRow {
  key: string;
  label: string;
  weight: number;
  /** 0-1, higher is better. */
  goodness: number;
  /** Points this row contributes (weight × goodness × 100). */
  contribution: number;
}

export interface ControllerMetrics {
  criticalUptimePct: number;
  waterAvailabilityPct: number;
  totalLoadShedKwh: number;
  sheddingEvents: number;
  recoveryTimeSec: number;
  recovered: boolean;
  minBatteryPct: number;
  instability: number;
  criticalInterruptions: number;
  score: number;
  scoreBreakdown: ScoreRow[];
}

interface MetricContext {
  eventEndTick: number;
  timestepMs: number;
}

function hospitalOperational(t: TickTelemetry): boolean {
  const h = t.resources.find((r) => r.id === "hospital");
  if (!h) return false;
  // The hospital is protected by every controller. It only counts as
  // interrupted if reserve is exhausted while the island is in deficit.
  const blackout = t.batteryPct <= 0.5 && t.netPowerKw < 0;
  return h.operatingPct >= 99 && !blackout;
}

export function computeMetrics(
  telemetry: TickTelemetry[],
  ctx: MetricContext,
  weights: ScoreWeights = DEFAULT_WEIGHTS,
): ControllerMetrics {
  const n = telemetry.length;
  const secPerTick = ctx.timestepMs / 1000;

  // --- Critical-service uptime + interruptions -------------------------
  let operationalTicks = 0;
  let criticalInterruptions = 0;
  let prevOperational = true;
  for (const t of telemetry) {
    const ok = hospitalOperational(t);
    if (ok) operationalTicks += 1;
    if (prevOperational && !ok) criticalInterruptions += 1;
    prevOperational = ok;
  }
  const criticalUptimePct = n ? (operationalTicks / n) * 100 : 100;

  // --- Water availability (mean desalination output) -----------------
  const waterAvailabilityPct = n
    ? telemetry.reduce((s, t) => s + t.desalOutputPct, 0) / n
    : 100;

  // --- Total load shed from flexible demand (kWh) -------------------
  let totalLoadShedKwh = 0;
  for (const t of telemetry) {
    for (const id of SHED_LOAD_RESOURCES) {
      const r = t.resources.find((x) => x.id === id);
      if (!r) continue;
      const missingFraction = Math.max(0, (100 - r.operatingPct) / 100);
      totalLoadShedKwh += missingFraction * r.baselineKw * SIM_HOURS_PER_TICK;
    }
  }

  // --- Number of shedding events (meaningful transitions) ----------
  let sheddingEvents = 0;
  const prevCurtailed: Record<string, boolean> = {};
  for (const id of FLEXIBLE) prevCurtailed[id] = false;
  for (const t of telemetry) {
    for (const id of FLEXIBLE) {
      const r = t.resources.find((x) => x.id === id);
      if (!r) continue;
      const curtailed =
        id === "desalination"
          ? r.operatingPct < 98
          : CURTAILED_STATES.has(r.state);
      if (curtailed && !prevCurtailed[id]) sheddingEvents += 1;
      prevCurtailed[id] = curtailed;
    }
  }

  // --- Minimum battery percentage --------------------------------
  const minBatteryPct = telemetry.reduce(
    (m, t) => Math.min(m, t.batteryPct),
    100,
  );

  // --- Recovery time (event end → sustained stable conditions) ---
  let recoveryTimeSec = 0;
  let recovered = false;
  {
    const stableAt = (t: TickTelemetry) =>
      t.filteredNetPowerKw > HEALTHY_NET_KW &&
      t.batteryPct > HEALTHY_BATTERY_PCT &&
      t.resources.every((r) => r.operatingPct >= 99);

    let streak = 0;
    let recoverTick = -1;
    for (const t of telemetry) {
      if (t.tick < ctx.eventEndTick) continue;
      streak = stableAt(t) ? streak + 1 : 0;
      if (streak >= SUSTAINED_RECOVERY_TICKS) {
        recoverTick = t.tick - SUSTAINED_RECOVERY_TICKS + 1;
        break;
      }
    }
    if (recoverTick >= 0) {
      recovered = true;
      recoveryTimeSec = Math.max(0, (recoverTick - ctx.eventEndTick) * secPerTick);
    } else {
      recovered = false;
      const lastTick = telemetry.length ? telemetry[telemetry.length - 1].tick : ctx.eventEndTick;
      recoveryTimeSec = Math.max(0, (lastTick - ctx.eventEndTick) * secPerTick);
    }
  }

  // --- Energy-balance instability (prototype metric v1) ----------
  // mean |Δ net power| per tick  +  60 × (flexible-load state changes / tick).
  // Higher = more oscillation / control hunting. See PROTOTYPE_SCORE_DISCLAIMER.
  let deltaSum = 0;
  for (let i = 1; i < n; i += 1) {
    deltaSum += Math.abs(telemetry[i].netPowerKw - telemetry[i - 1].netPowerKw);
  }
  const meanAbsDelta = n > 1 ? deltaSum / (n - 1) : 0;
  let stateChanges = 0;
  const prevState: Record<string, string> = {};
  for (const t of telemetry) {
    for (const id of FLEXIBLE) {
      const r = t.resources.find((x) => x.id === id);
      if (!r) continue;
      if (prevState[id] !== undefined && prevState[id] !== r.state) {
        stateChanges += 1;
      }
      prevState[id] = r.state;
    }
  }
  const churn = n ? (60 * stateChanges) / n : 0;
  const instability = Math.round(meanAbsDelta + churn);

  const metrics: Omit<ControllerMetrics, "score" | "scoreBreakdown"> = {
    criticalUptimePct: round2(criticalUptimePct),
    waterAvailabilityPct: round2(waterAvailabilityPct),
    totalLoadShedKwh: round2(totalLoadShedKwh),
    sheddingEvents,
    recoveryTimeSec: round2(recoveryTimeSec),
    recovered,
    minBatteryPct: round2(minBatteryPct),
    instability,
    criticalInterruptions,
  };

  const { score, scoreBreakdown } = computeScore(metrics, weights);
  return { ...metrics, score, scoreBreakdown };
}

export function computeScore(
  m: Omit<ControllerMetrics, "score" | "scoreBreakdown">,
  weights: ScoreWeights = DEFAULT_WEIGHTS,
): { score: number; scoreBreakdown: ScoreRow[] } {
  const g = {
    criticalUptime: clamp(m.criticalUptimePct / 100, 0, 1),
    waterAvailability: clamp(m.waterAvailabilityPct / 100, 0, 1),
    minBattery: clamp(m.minBatteryPct / 100, 0, 1),
    loadShed: 1 - clamp(m.totalLoadShedKwh / SCORE_REFERENCES.loadShedKwh, 0, 1),
    sheddingEvents:
      1 - clamp(m.sheddingEvents / SCORE_REFERENCES.sheddingEvents, 0, 1),
    recoveryTime:
      1 - clamp(m.recoveryTimeSec / SCORE_REFERENCES.recoverySec, 0, 1),
    instability: 1 - clamp(m.instability / SCORE_REFERENCES.instability, 0, 1),
  };

  const labels: Record<keyof ScoreWeights, string> = {
    criticalUptime: "Critical-service uptime",
    waterAvailability: "Water availability",
    minBattery: "Minimum battery",
    loadShed: "Total load shed",
    sheddingEvents: "Shedding events",
    recoveryTime: "Recovery time",
    instability: "Energy-balance stability",
  };

  const scoreBreakdown: ScoreRow[] = (
    Object.keys(weights) as Array<keyof ScoreWeights>
  ).map((key) => {
    const weight = weights[key];
    const goodness = g[key];
    return {
      key,
      label: labels[key],
      weight,
      goodness: round2(goodness),
      contribution: round2(weight * goodness * 100),
    };
  });

  const base = scoreBreakdown.reduce((s, r) => s + r.contribution, 0);
  const penalty = m.criticalInterruptions * CRITICAL_INTERRUPTION_PENALTY;
  if (penalty > 0) {
    scoreBreakdown.push({
      key: "criticalInterruptionPenalty",
      label: "Critical-service interruption penalty",
      weight: 0,
      goodness: 0,
      contribution: round2(-penalty),
    });
  }
  const score = round2(clamp(base - penalty, 0, 100));
  return { score, scoreBreakdown };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export const PROTOTYPE_SCORE_DISCLAIMER =
  "Prototype Evaluation Score. Weighting is configurable and is not presented " +
  "as a scientifically optimal utility-grid metric.";
