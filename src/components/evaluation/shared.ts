// Shared presentation helpers for the Controller Evaluation page.

import type { AggregateMetrics } from "@/lib/nimbus/evaluation";
import type { ControllerMode } from "@/lib/nimbus/types";

export const EVAL_MODES: ControllerMode[] = ["naive", "reactive", "nimbus"];

export const CTRL_LABEL: Record<ControllerMode, string> = {
  naive: "Naive",
  reactive: "Reactive",
  nimbus: "Nimbus",
};

/** Naive: muted sage-grey. Reactive: amber. Nimbus: emerald. */
export const CTRL_COLOR: Record<ControllerMode, string> = {
  naive: "#8ca39a",
  reactive: "#e9a23b",
  nimbus: "#157a52",
};

export type Direction = "higher" | "lower";

export interface MetricRow {
  key: string;
  label: string;
  unit: string;
  better: Direction;
  get: (m: AggregateMetrics) => number;
  format: (n: number) => string;
}

const n1 = (n: number) => (Math.round(n * 10) / 10).toLocaleString("en-US");
const n0 = (n: number) => Math.round(n).toLocaleString("en-US");

export const METRIC_ROWS: MetricRow[] = [
  {
    key: "criticalUptimePct",
    label: "Critical-service uptime",
    unit: "%",
    better: "higher",
    get: (m) => m.criticalUptimePct,
    format: (n) => `${n1(n)}%`,
  },
  {
    key: "waterAvailabilityPct",
    label: "Water availability",
    unit: "%",
    better: "higher",
    get: (m) => m.waterAvailabilityPct,
    format: (n) => `${n1(n)}%`,
  },
  {
    key: "totalLoadShedKwh",
    label: "Total load shed",
    unit: "kWh",
    better: "lower",
    get: (m) => m.totalLoadShedKwh,
    format: (n) => `${n1(n)} kWh`,
  },
  {
    key: "sheddingEvents",
    label: "Number of shedding events",
    unit: "count",
    better: "lower",
    get: (m) => m.sheddingEvents,
    format: (n) => n1(n),
  },
  {
    key: "recoveryTimeSec",
    label: "Recovery time",
    unit: "seconds",
    better: "lower",
    get: (m) => m.recoveryTimeSec,
    format: (n) => `${n1(n)} s`,
  },
  {
    key: "minBatteryPct",
    label: "Minimum battery percentage",
    unit: "%",
    better: "higher",
    get: (m) => m.minBatteryPct,
    format: (n) => `${n1(n)}%`,
  },
  {
    key: "instability",
    label: "Energy-balance instability",
    unit: "prototype index",
    better: "lower",
    get: (m) => m.instability,
    format: (n) => n0(n),
  },
  {
    key: "criticalInterruptions",
    label: "Critical-service interruptions",
    unit: "count",
    better: "lower",
    get: (m) => m.criticalInterruptions,
    format: (n) => n1(n),
  },
  {
    key: "score",
    label: "Prototype Nimbus Score",
    unit: "prototype score",
    better: "higher",
    get: (m) => m.score,
    format: (n) => `${n1(n)} / 100`,
  },
];

/** Which controllers hold the best value for a row (ties allowed). */
export function bestModes(
  row: MetricRow,
  per: Record<ControllerMode, AggregateMetrics>,
): Set<ControllerMode> {
  const vals = EVAL_MODES.map((mode) => ({ mode, v: row.get(per[mode]) }));
  const target =
    row.better === "higher"
      ? Math.max(...vals.map((x) => x.v))
      : Math.min(...vals.map((x) => x.v));
  const winners = new Set<ControllerMode>();
  for (const x of vals) {
    if (Math.abs(x.v - target) < 1e-6) winners.add(x.mode);
  }
  // Not a "best" highlight if every controller is identical.
  return winners.size === EVAL_MODES.length ? new Set() : winners;
}
