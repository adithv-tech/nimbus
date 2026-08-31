// ============================================================================
// UI-facing derivations from real simulation state.
//
// Nothing here invents data. Every string and indicator below is computed from
// the live IslandState / HistoryPoint values produced by NimbusSimulation.
// ============================================================================

import { SOLAR_NOMINAL_KW, WIND_NOMINAL_KW } from "./config";
import type {
  HistoryPoint,
  IslandResource,
  IslandState,
  ResourceId,
} from "./types";
import { kw, pct } from "@/lib/utils";

/** Plain-language operational priority shown on each resource card. */
export const RESOURCE_PRIORITY: Record<ResourceId, string> = {
  hospital: "Essential",
  desalination: "High Priority",
  residential: "Community",
  resort: "Flexible",
};

// ---------------------------------------------------------------------------
// Hero status sentence — derived from severity, trajectory and active event.
// ---------------------------------------------------------------------------

export function statusSentence(state: IslandState): string {
  const evt = state.activeEventLabel;
  const prefix = evt ? `${evt} in progress. ` : "";

  switch (state.severity) {
    case "critical":
      return `${prefix}Nimbus is prioritising the hospital and water services to preserve battery reserve.`;
    case "warning":
      return `${prefix}Renewable output is under pressure. Nimbus is trimming flexible demand to protect critical services.`;
    case "watch":
      return `${prefix}A small imbalance is developing. Nimbus is watching battery reserve and preparing protective actions.`;
    default:
      if (evt) {
        return `${evt} is easing. The island absorbed the disturbance and every critical service stayed protected.`;
      }
      return "Island energy systems are balanced and every critical service is fully protected.";
  }
}

/** One-word system status word for the header pill. */
export const STATUS_WORD: Record<IslandState["severity"], string> = {
  stable: "Stable",
  watch: "Watch",
  warning: "Warning",
  critical: "Critical",
};

// ---------------------------------------------------------------------------
// Metric trend indicators — computed from recorded history, not guessed.
// ---------------------------------------------------------------------------

export type TrendKind = "generation" | "demand" | "balance" | "battery";
export interface Trend {
  dir: "up" | "down" | "flat";
  glyph: string;
  label: string;
  tone: "good" | "bad" | "neutral";
}

const FLAT: Trend = { dir: "flat", glyph: "→", label: "Steady", tone: "neutral" };

function labelFor(kind: TrendKind, dir: "up" | "down" | "flat"): string {
  if (dir === "flat") {
    return kind === "battery" ? "Holding" : kind === "balance" ? "Stable" : "Steady";
  }
  const up = dir === "up";
  switch (kind) {
    case "generation":
      return up ? "Recovering" : "Declining";
    case "demand":
      return up ? "Rising" : "Easing";
    case "balance":
      return up ? "Improving" : "Deteriorating";
    case "battery":
      return up ? "Charging" : "Draining";
  }
}

function toneFor(kind: TrendKind, dir: "up" | "down" | "flat"): Trend["tone"] {
  if (dir === "flat") return "neutral";
  const up = dir === "up";
  if (kind === "demand") return up ? "bad" : "good";
  return up ? "good" : "bad";
}

/**
 * Compare the mean of the most recent samples with the mean of an earlier
 * window in the same history buffer. Returns a direction + human label.
 */
export function metricTrend(
  history: HistoryPoint[],
  key: keyof HistoryPoint,
  kind: TrendKind,
): Trend {
  if (history.length < 12) return FLAT;

  const recent = history.slice(-5);
  const earlier = history.slice(-16, -11);
  if (earlier.length < 3) return FLAT;

  const mean = (rows: HistoryPoint[]) =>
    rows.reduce((s, r) => s + (r[key] as number), 0) / rows.length;

  const now = mean(recent);
  const before = mean(earlier);
  const delta = now - before;
  const scale = Math.max(40, Math.abs(before));
  const rel = delta / scale;

  const threshold = kind === "battery" ? 0.01 : 0.03;
  let dir: "up" | "down" | "flat" = "flat";
  if (rel > threshold) dir = "up";
  else if (rel < -threshold) dir = "down";

  return {
    dir,
    glyph: dir === "up" ? "↑" : dir === "down" ? "↓" : "→",
    label: labelFor(kind, dir),
    tone: toneFor(kind, dir),
  };
}

// ---------------------------------------------------------------------------
// Per-resource plain-language explanation — composed from the resource's
// current state and live numbers.
// ---------------------------------------------------------------------------

export function resourceExplanation(
  r: IslandResource,
  state: IslandState,
): string {
  const p = pct(r.operatingPct);
  const d = kw(r.currentDemandKw);
  const evt = state.activeEventLabel;
  const during = evt ? ` during the ${evt.toLowerCase()}` : " during the shortfall";

  switch (r.state) {
    case "protected":
      return `Critical care stays fully powered at ${p} — Nimbus never sheds the hospital.`;
    case "normal":
      return `Running normally at ${p}, drawing ${d} to meet island demand.`;
    case "restoring":
      return `Coming back online gradually — now at ${p} as generation headroom returns.`;
    case "cooldown":
      return `Held at ${p} through the cooldown window before restoration can begin.`;
    case "throttled":
      return r.id === "desalination"
        ? `Water production eased to ${p} (${d}) to preserve battery reserve — the plant never stops.`
        : `Output eased to ${p} (${d}) to preserve battery reserve.`;
    case "reduced":
      return `Demand reduced to ${p} (${d})${during} to slow battery drain while essentials stay powered.`;
    case "shed":
      return `Temporarily offline to protect the hospital, water and homes${during}.`;
  }
}

// ---------------------------------------------------------------------------
// Energy-flow intensities — 0..1 activity for each link in the flow diagram.
// ---------------------------------------------------------------------------

export interface FlowModel {
  solar: number; // 0..1 renewable activity
  wind: number;
  batteryCharging: boolean;
  batteryFlow: number; // 0..1 magnitude of battery charge/discharge
  batteryPct: number;
  loads: Array<{
    id: ResourceId;
    label: string;
    intensity: number; // 0..1 (operatingPct)
    demandKw: number;
    state: IslandResource["state"];
    off: boolean;
  }>;
}

export function flowModel(state: IslandState): FlowModel {
  const solar = clamp01(state.solarKw / SOLAR_NOMINAL_KW);
  const wind = clamp01(state.windKw / WIND_NOMINAL_KW);

  // Battery flow magnitude relative to a nominal 1200 kW swing.
  const batteryFlow = clamp01(Math.abs(state.netPowerKw) / 1200);

  return {
    solar,
    wind,
    batteryCharging: state.netPowerKw >= 0,
    batteryFlow,
    batteryPct: state.batteryPct,
    loads: state.resources.map((r) => ({
      id: r.id,
      label: r.label,
      intensity: clamp01(r.operatingPct / 100),
      demandKw: r.currentDemandKw,
      state: r.state,
      off: r.operatingPct <= 1,
    })),
  };
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}
