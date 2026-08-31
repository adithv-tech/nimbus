// ============================================================================
// Local evaluation runner (pure TypeScript)
// ============================================================================
//
// For every scenario: create the scenario state, run Naive, recreate the exact
// same state and run Reactive, recreate it again and run Nimbus. Each engine is
// constructed fresh from the same ScenarioConfig, so all three controllers face
// an identical disturbance. Simulation runs as a tight computational loop — no
// setInterval, no sleep, no wall-clock pacing.
// ============================================================================

import {
  computeMetrics,
  DEFAULT_WEIGHTS,
  type ControllerMetrics,
  type ScoreWeights,
} from "./metrics";
import {
  generateScenario,
  ScenarioEngine,
  validateScenario,
  type ScenarioConfig,
} from "./scenario";
import type { ControllerMode } from "./types";

export const SCENARIO_COUNTS = [10, 25, 50, 100] as const;
export type ScenarioCount = (typeof SCENARIO_COUNTS)[number];

const MODES: ControllerMode[] = ["naive", "reactive", "nimbus"];

/** Base seed for scenario generation — deterministic run-to-run. */
export const EVALUATION_BASE_SEED = 0x4e696d62; // "Nimb"

export interface ScenarioResult {
  config: ScenarioConfig;
  perController: Record<ControllerMode, ControllerMetrics>;
}

export interface AggregateMetrics extends ControllerMetrics {
  /** Scenarios in which this controller interrupted a critical service. */
  scenariosWithInterruption: number;
}

export interface EvaluationResult {
  requestedCount: number;
  completedCount: number;
  baseSeed: number;
  weights: ScoreWeights;
  generatedAtIso: string;
  perController: Record<ControllerMode, AggregateMetrics>;
  scenarios: ScenarioResult[];
  sampleScenario: ScenarioConfig;
}

export interface EvaluationProgress {
  completed: number;
  total: number;
  currentScenarioId: string;
  currentEventType: string;
  currentController: ControllerMode | null;
}

function seedFor(base: number, index: number): number {
  // Spread seeds far apart so consecutive scenarios are uncorrelated.
  return (base + index * 2654435761) >>> 0;
}

/** Run all three controllers on one scenario. */
export function runScenario(
  config: ScenarioConfig,
  weights: ScoreWeights = DEFAULT_WEIGHTS,
  onController?: (mode: ControllerMode) => void,
): ScenarioResult {
  const problems = validateScenario(config);
  if (problems.length > 0) {
    throw new Error(`invalid scenario ${config.scenarioId}: ${problems.join("; ")}`);
  }

  const perController = {} as Record<ControllerMode, ControllerMetrics>;
  for (const mode of MODES) {
    onController?.(mode);
    const engine = new ScenarioEngine(config, mode);
    const telemetry = engine.run();
    perController[mode] = computeMetrics(
      telemetry,
      { eventEndTick: engine.eventEndTick(), timestepMs: config.timestepMs },
      weights,
    );
  }
  return { config, perController };
}

function aggregate(
  requestedCount: number,
  baseSeed: number,
  weights: ScoreWeights,
  scenarios: ScenarioResult[],
): EvaluationResult {
  const perController = {} as Record<ControllerMode, AggregateMetrics>;
  const nScn = scenarios.length || 1;

  for (const mode of MODES) {
    const rows = scenarios.map((s) => s.perController[mode]);
    const avg = (pick: (m: ControllerMetrics) => number) =>
      Math.round((rows.reduce((s, m) => s + pick(m), 0) / nScn) * 100) / 100;

    const breakdownKeys = rows[0]?.scoreBreakdown.map((r) => r.key) ?? [];
    const scoreBreakdown = breakdownKeys.map((key) => {
      const cells = rows
        .flatMap((m) => m.scoreBreakdown)
        .filter((r) => r.key === key);
      const mean = (pick: (r: (typeof cells)[number]) => number) =>
        Math.round((cells.reduce((s, r) => s + pick(r), 0) / nScn) * 100) / 100;
      return {
        key,
        label: cells[0]?.label ?? key,
        weight: cells[0]?.weight ?? 0,
        goodness: mean((r) => r.goodness),
        contribution: mean((r) => r.contribution),
      };
    });

    perController[mode] = {
      criticalUptimePct: avg((m) => m.criticalUptimePct),
      waterAvailabilityPct: avg((m) => m.waterAvailabilityPct),
      totalLoadShedKwh: avg((m) => m.totalLoadShedKwh),
      sheddingEvents: avg((m) => m.sheddingEvents),
      recoveryTimeSec: avg((m) => m.recoveryTimeSec),
      recovered: rows.every((m) => m.recovered),
      minBatteryPct: avg((m) => m.minBatteryPct),
      instability: avg((m) => m.instability),
      criticalInterruptions: avg((m) => m.criticalInterruptions),
      score: avg((m) => m.score),
      scoreBreakdown,
      scenariosWithInterruption: rows.filter(
        (m) => m.criticalInterruptions > 0,
      ).length,
    };
  }

  return {
    requestedCount,
    completedCount: scenarios.length,
    baseSeed,
    weights,
    generatedAtIso: new Date().toISOString(),
    perController,
    scenarios,
    sampleScenario: scenarios[0]?.config ?? generateScenario(seedFor(baseSeed, 0), 0),
  };
}

/** Synchronous full run. Fast enough for 100 scenarios. */
export function runEvaluation(
  count: number,
  weights: ScoreWeights = DEFAULT_WEIGHTS,
  baseSeed: number = EVALUATION_BASE_SEED,
): EvaluationResult {
  const scenarios: ScenarioResult[] = [];
  for (let i = 0; i < count; i += 1) {
    scenarios.push(runScenario(generateScenario(seedFor(baseSeed, i), i), weights));
  }
  return aggregate(count, baseSeed, weights, scenarios);
}

/**
 * Streaming run: identical maths to runEvaluation, but yields to the event loop
 * between scenarios so a progress UI can paint. The yield is a UI concern only
 * — it never paces or throttles the simulation itself.
 */
export async function runEvaluationStreaming(
  count: number,
  onProgress: (p: EvaluationProgress) => void,
  weights: ScoreWeights = DEFAULT_WEIGHTS,
  baseSeed: number = EVALUATION_BASE_SEED,
): Promise<EvaluationResult> {
  const scenarios: ScenarioResult[] = [];
  for (let i = 0; i < count; i += 1) {
    const config = generateScenario(seedFor(baseSeed, i), i);
    onProgress({
      completed: i,
      total: count,
      currentScenarioId: config.scenarioId,
      currentEventType: config.eventType,
      currentController: null,
    });
    const result = runScenario(config, weights, (mode) => {
      onProgress({
        completed: i,
        total: count,
        currentScenarioId: config.scenarioId,
        currentEventType: config.eventType,
        currentController: mode,
      });
    });
    scenarios.push(result);
    onProgress({
      completed: i + 1,
      total: count,
      currentScenarioId: config.scenarioId,
      currentEventType: config.eventType,
      currentController: null,
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  return aggregate(count, baseSeed, weights, scenarios);
}
