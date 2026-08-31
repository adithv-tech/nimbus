// ============================================================================
// Deterministic plain-English explanation templates
// ============================================================================
//
// These templates are the DEFAULT explanation source for every controller.
// The optional /api/explain route can rephrase them with an LLM, but it always
// falls back to exactly these strings — the app never depends on Groq.
// ============================================================================

import type {
  ControllerMode,
  IslandState,
  Severity,
  Trajectory,
} from "./types";

export const REASON_CODES = {
  ALL_NOMINAL: "ALL_NOMINAL",
  STORM_ONSET: "STORM_ONSET",
  RESORT_REDUCED: "RESORT_REDUCED",
  RESORT_SHED: "RESORT_SHED",
  RESIDENTIAL_REDUCED: "RESIDENTIAL_REDUCED",
  DESAL_THROTTLED: "DESAL_THROTTLED",
  EARLY_ACTION: "EARLY_ACTION",
  RECOVERY: "RECOVERY",
} as const;

export type ReasonCode = (typeof REASON_CODES)[keyof typeof REASON_CODES];

interface Template {
  action: string;
  explanation: string;
  expectedOutcome: string;
}

export const EXPLANATION_TEMPLATES: Record<ReasonCode, Template> = {
  ALL_NOMINAL: {
    action: "Hold all services at full output",
    explanation:
      "Energy supply is meeting island demand. All services are operating normally and battery reserve is healthy.",
    expectedOutcome:
      "No load changes required. Nimbus keeps monitoring generation, demand, and the filtered energy balance every tick.",
  },
  STORM_ONSET: {
    action: "Enter storm posture and protect critical loads",
    explanation:
      "An event has cut renewable generation. Nimbus locked the hospital at full power and is watching the filtered balance and battery reserve closely.",
    expectedOutcome:
      "The hospital stays protected. If the shortfall grows, Nimbus trims flexible demand starting with the resort district.",
  },
  RESORT_REDUCED: {
    action: "Reduce resort district demand",
    explanation:
      "Generation is below demand and the filtered balance is falling. Nimbus reduced the resort district first because it is the most discretionary load on the island.",
    expectedOutcome:
      "Net power moves back toward balance and battery drain slows. The hospital and desalination are untouched.",
  },
  RESORT_SHED: {
    action: "Shed the resort district",
    explanation:
      "The shortfall is severe. Nimbus shed the resort district entirely to preserve battery reserve for the hospital, desalination, and homes.",
    expectedOutcome:
      "A large block of flexible demand is removed immediately, buying time for critical services until generation recovers.",
  },
  RESIDENTIAL_REDUCED: {
    action: "Reduce residential demand",
    explanation:
      "Even with the resort offline the island is still short on power. Nimbus reduced residential load to a conservation level while keeping essential household service.",
    expectedOutcome:
      "Battery drain slows further. Desalination keeps running and the hospital stays at full power.",
  },
  DESAL_THROTTLED: {
    action: "Throttle desalination toward its safe minimum",
    explanation:
      "The PD desalination loop is walking the plant down smoothly as the filtered balance stays negative. It never stops — water production continues at a reduced rate.",
    expectedOutcome:
      "Desalination steps down gradually (100 → 88 → 74 → 62 …) so the island reaches its lowest sustainable draw without an abrupt cut.",
  },
  EARLY_ACTION: {
    action: "Act early on a worsening trajectory",
    explanation:
      "Battery reserve is still acceptable, but filtered velocity and acceleration show the energy balance deteriorating quickly. Nimbus is trimming flexible demand now to avoid an abrupt cut later.",
    expectedOutcome:
      "The rate of battery drain flattens before reserve gets low. Nimbus can then restore services gradually instead of in a panic.",
  },
  RECOVERY: {
    action: "Restore services toward normal",
    explanation:
      "Generation now exceeds demand and the recovery has been sustained through the cooldown window. Nimbus is bringing services back online one at a time in reverse priority order.",
    expectedOutcome:
      "Desalination, then residential, then the resort return to full output as headroom allows. Nothing is restored all at once.",
  },
};

export function severityLabel(severity: Severity): string {
  return { stable: "Stable", watch: "Watch", warning: "Warning", critical: "Critical" }[
    severity
  ];
}

export function trajectoryLabel(trajectory: Trajectory): string {
  return {
    stable: "Stable",
    improving: "Improving",
    deteriorating: "Deteriorating",
    critical: "Critical",
  }[trajectory];
}

const CONTROLLER_LABEL: Record<ControllerMode, string> = {
  naive: "The naive controller",
  reactive: "The reactive controller",
  nimbus: "Nimbus",
};

/** Short headline summarising the whole island, used above the explanation. */
export function headlineFor(state: IslandState): string {
  const who = CONTROLLER_LABEL[state.controllerMode];
  if (state.activeEventLabel) {
    return `${state.activeEventLabel} active — ${who} is protecting critical island services.`;
  }
  switch (state.severity) {
    case "stable":
      return "All island services nominal.";
    case "watch":
      return `Minor imbalance — ${who} is watching battery reserve.`;
    case "warning":
      return `Power shortfall — ${who} is trimming flexible demand.`;
    case "critical":
      return `Severe shortfall — ${who} is preserving reserve for critical loads.`;
  }
}
