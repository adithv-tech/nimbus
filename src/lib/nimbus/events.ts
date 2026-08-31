// ============================================================================
// Event engine
// ============================================================================
//
// One event is active at a time. Each event has a trapezoidal intensity curve
// (ramp → hold → ease) and then auto-clears. Generation factors lerp between 1
// and their peak value by intensity; demand surges lerp from 0 to their peak.
// Nothing is ever permanently broken — once the curve returns to 0 the island
// is back to its healthy baseline.
//
// All durations and magnitudes are PROTOTYPE-TUNABLE parameters.
// ============================================================================

import type { EventId, ResourceId } from "./types";

export interface EventPhase {
  rampTicks: number;
  holdTicks: number;
  easeTicks: number;
}

export interface EventDef {
  id: Exclude<EventId, null>;
  label: string;
  blurb: string;
  phase: EventPhase;
  /** Multiplier applied to solar generation at peak intensity (1 = no effect). */
  solarFactor: number;
  /** Multiplier applied to wind generation at peak intensity (1 = no effect). */
  windFactor: number;
  /** Additional demand (kW) added to a resource at peak intensity. */
  demandSurgeKw: Partial<Record<ResourceId, number>>;
}

// ~250ms per tick. Every event ramps in, holds, then eases back to baseline.
export const EVENT_DEFS: Record<Exclude<EventId, null>, EventDef> = {
  storm: {
    id: "storm",
    label: "Storm",
    blurb: "Major solar and wind reduction as a storm front rolls over the island.",
    phase: { rampTicks: 24, holdTicks: 120, easeTicks: 180 },
    solarFactor: 0.18,
    windFactor: 0.45,
    demandSurgeKw: {},
  },
  cloud_cover: {
    id: "cloud_cover",
    label: "Cloud Cover",
    blurb: "Moderate solar reduction from a thick, slow-moving cloud bank.",
    phase: { rampTicks: 30, holdTicks: 160, easeTicks: 140 },
    solarFactor: 0.5,
    windFactor: 0.95,
    demandSurgeKw: {},
  },
  wind_drop: {
    id: "wind_drop",
    label: "Wind Drop",
    blurb: "Rapid collapse of the trade winds — wind output falls away quickly.",
    phase: { rampTicks: 10, holdTicks: 130, easeTicks: 150 },
    solarFactor: 1,
    windFactor: 0.18,
    demandSurgeKw: {},
  },
  tourist_surge: {
    id: "tourist_surge",
    label: "Tourist Surge",
    blurb: "A cruise ship arrives: resort and residential demand climb sharply.",
    phase: { rampTicks: 24, holdTicks: 150, easeTicks: 130 },
    solarFactor: 1,
    windFactor: 1,
    demandSurgeKw: { resort: 800, residential: 950 },
  },
  water_emergency: {
    id: "water_emergency",
    label: "Water Emergency",
    blurb: "Reservoir contamination forces the desalination plant to run harder.",
    phase: { rampTicks: 24, holdTicks: 150, easeTicks: 130 },
    solarFactor: 1,
    windFactor: 1,
    demandSurgeKw: { desalination: 1500 },
  },
  compound_crisis: {
    id: "compound_crisis",
    label: "Compound Crisis",
    blurb: "Generation loss and a demand spike hit at once — the worst case.",
    phase: { rampTicks: 18, holdTicks: 150, easeTicks: 180 },
    solarFactor: 0.3,
    windFactor: 0.4,
    demandSurgeKw: { residential: 380, resort: 260 },
  },
};

export interface ActiveEvent {
  def: EventDef;
  ticks: number;
}

/** Trapezoidal intensity 0..1 across ramp / hold / ease, then 0 (auto-clear). */
export function eventIntensity(evt: ActiveEvent): number {
  const { rampTicks, holdTicks, easeTicks } = evt.def.phase;
  const t = evt.ticks;
  if (t <= 0) return 0;
  if (t < rampTicks) return t / rampTicks;
  if (t < rampTicks + holdTicks) return 1;
  const afterHold = t - rampTicks - holdTicks;
  if (afterHold >= easeTicks) return 0;
  return 1 - afterHold / easeTicks;
}

/** True once the event curve has fully returned to baseline. */
export function eventFinished(evt: ActiveEvent): boolean {
  const { rampTicks, holdTicks, easeTicks } = evt.def.phase;
  return evt.ticks >= rampTicks + holdTicks + easeTicks;
}

export interface EventEffect {
  solarFactor: number;
  windFactor: number;
  demandSurgeKw: Record<ResourceId, number>;
}

const NO_SURGE: Record<ResourceId, number> = {
  hospital: 0,
  desalination: 0,
  residential: 0,
  resort: 0,
};

/** Resolve the current generation/demand effect of an active event. */
export function resolveEventEffect(evt: ActiveEvent | null): EventEffect {
  if (!evt) {
    return { solarFactor: 1, windFactor: 1, demandSurgeKw: { ...NO_SURGE } };
  }
  const k = eventIntensity(evt);
  const lerp = (peak: number) => 1 + (peak - 1) * k;
  const surge: Record<ResourceId, number> = { ...NO_SURGE };
  for (const [id, kw] of Object.entries(evt.def.demandSurgeKw)) {
    surge[id as ResourceId] = (kw ?? 0) * k;
  }
  return {
    solarFactor: lerp(evt.def.solarFactor),
    windFactor: lerp(evt.def.windFactor),
    demandSurgeKw: surge,
  };
}
