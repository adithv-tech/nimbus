// Shared label / class maps for Nimbus dashboard components.

import type {
  ControllerMode,
  Criticality,
  EventId,
  ResourceState,
  Severity,
  Trajectory,
} from "@/lib/nimbus/types";

export const severityClass: Record<Severity, string> = {
  stable: "sev-stable",
  watch: "sev-watch",
  warning: "sev-warning",
  critical: "sev-critical",
};

export const severityText: Record<Severity, string> = {
  stable: "Stable",
  watch: "Watch",
  warning: "Warning",
  critical: "Critical",
};

export const trajectoryClass: Record<Trajectory, string> = {
  stable: "sev-stable",
  improving: "sev-stable",
  deteriorating: "sev-warning",
  critical: "sev-critical",
};

export const trajectoryText: Record<Trajectory, string> = {
  stable: "Stable",
  improving: "Improving",
  deteriorating: "Deteriorating",
  critical: "Critical",
};

export const resourceStateText: Record<ResourceState, string> = {
  protected: "Protected",
  normal: "Nominal",
  throttled: "Throttled",
  reduced: "Reduced",
  shed: "Shed",
  cooldown: "Cooldown",
  restoring: "Restoring",
};

export const criticalityText: Record<Criticality, string> = {
  vital: "Vital",
  essential: "Essential",
  flexible: "Flexible",
  discretionary: "Discretionary",
};

export const controllerLabel: Record<ControllerMode, string> = {
  naive: "Naive",
  reactive: "Reactive",
  nimbus: "Nimbus",
};

export const controllerBlurb: Record<ControllerMode, string> = {
  naive: "Battery % thresholds only. Abrupt cuts, no early warning, no PD control.",
  reactive: "Battery % + live net power with basic hysteresis. Trims the resort first.",
  nimbus:
    "Filtered velocity / acceleration early warning, PD desalination, staged restoration.",
};

export const eventLabel: Record<Exclude<EventId, null>, string> = {
  storm: "Storm",
  cloud_cover: "Cloud Cover",
  wind_drop: "Wind Drop",
  tourist_surge: "Tourist Surge",
  water_emergency: "Water Emergency",
  compound_crisis: "Compound Crisis",
};

export function netPowerClass(netKw: number): string {
  if (netKw > 30) return "sev-stable";
  if (netKw >= -40) return "sev-watch";
  if (netKw >= -260) return "sev-warning";
  return "sev-critical";
}

export function velocityClass(v: number): string {
  if (v > 40) return "sev-stable";
  if (v >= -40) return "sev-watch";
  if (v >= -150) return "sev-warning";
  return "sev-critical";
}
