// ============================================================================
// Stability signal processing
// ============================================================================
//
// Shared by every controller so the Stability Panel reads identically no matter
// which controller is driving — only the *response* to these signals differs.
//
//   filteredNetPowerKw  = EMA(energyBalanceKw)
//   velocityKwS         = EMA( d(filtered)/dt )
//   accelerationKwS2    = EMA( d(velocity)/dt )
// ============================================================================

import { DT_SECONDS, TUNABLES } from "./config";
import type { Severity, StabilitySignals, Trajectory } from "./types";

export class SignalProcessor {
  private filtered = 0;
  private velocity = 0;
  private acceleration = 0;
  private prevFiltered = 0;
  private prevVelocity = 0;
  private primed = false;

  reset(): void {
    this.filtered = 0;
    this.velocity = 0;
    this.acceleration = 0;
    this.prevFiltered = 0;
    this.prevVelocity = 0;
    this.primed = false;
  }

  /** Feed one raw energy-balance sample and return the full signal block. */
  update(energyBalanceKw: number, batteryPct: number): StabilitySignals {
    const { netPowerEmaAlpha, velocityEmaAlpha, accelerationEmaAlpha } = TUNABLES;

    if (!this.primed) {
      this.filtered = energyBalanceKw;
      this.prevFiltered = energyBalanceKw;
      this.primed = true;
    } else {
      this.prevFiltered = this.filtered;
      this.filtered =
        netPowerEmaAlpha * energyBalanceKw +
        (1 - netPowerEmaAlpha) * this.filtered;
    }

    const rawVelocity = (this.filtered - this.prevFiltered) / DT_SECONDS;
    this.prevVelocity = this.velocity;
    this.velocity =
      velocityEmaAlpha * rawVelocity + (1 - velocityEmaAlpha) * this.velocity;

    const rawAccel = (this.velocity - this.prevVelocity) / DT_SECONDS;
    this.acceleration =
      accelerationEmaAlpha * rawAccel +
      (1 - accelerationEmaAlpha) * this.acceleration;

    const severity = classifySeverity(batteryPct, this.filtered);
    const trajectory = classifyTrajectory(
      this.velocity,
      this.acceleration,
      severity,
    );

    return {
      energyBalanceKw: round(energyBalanceKw),
      filteredNetPowerKw: round(this.filtered),
      velocityKwS: round2(this.velocity),
      accelerationKwS2: round2(this.acceleration),
      severity,
      trajectory,
      interpretation: interpret(
        this.filtered,
        this.velocity,
        severity,
        trajectory,
      ),
    };
  }
}

export function classifySeverity(
  batteryPct: number,
  filteredNetPowerKw: number,
): Severity {
  const s = TUNABLES.severity;
  if (
    batteryPct < s.batteryCriticalPct ||
    filteredNetPowerKw < s.filteredNetCriticalKw
  ) {
    return "critical";
  }
  if (
    batteryPct < s.batteryWarningPct ||
    filteredNetPowerKw < s.filteredNetWarningKw
  ) {
    return "warning";
  }
  if (
    batteryPct < s.batteryWatchPct ||
    filteredNetPowerKw < s.filteredNetWatchKw
  ) {
    return "watch";
  }
  return "stable";
}

export function classifyTrajectory(
  velocityKwS: number,
  accelerationKwS2: number,
  severity: Severity,
): Trajectory {
  const t = TUNABLES.trajectory;

  // When the island is comfortably healthy, gust noise on the velocity signal
  // must not read as a worsening trajectory.
  if (severity === "stable") {
    if (velocityKwS > t.improvingVelocityKwS) return "improving";
    if (velocityKwS < t.criticalVelocityKwS) return "deteriorating";
    return "stable";
  }

  if (
    velocityKwS < t.criticalVelocityKwS ||
    (severity === "critical" && velocityKwS < t.deterioratingVelocityKwS)
  ) {
    return "critical";
  }
  if (velocityKwS < t.deterioratingVelocityKwS) return "deteriorating";
  if (velocityKwS > t.improvingVelocityKwS && accelerationKwS2 >= -20) {
    return "improving";
  }
  return "stable";
}

/** Plain-English reading of the signal block for the Stability Panel. */
export function interpret(
  filteredNetPowerKw: number,
  velocityKwS: number,
  severity: Severity,
  trajectory: Trajectory,
): string {
  if (trajectory === "critical") {
    return "Renewable generation is falling sharply. The active controller should be preserving critical services before the battery runs low.";
  }
  if (trajectory === "deteriorating") {
    return "The energy balance is trending down. Flexible demand should be trimmed now to avoid abrupt cuts later.";
  }
  if (trajectory === "improving") {
    return "Conditions are recovering. Services should be restored gradually once the recovery is sustained.";
  }
  if (severity === "stable" && filteredNetPowerKw >= 0) {
    return "Generation is comfortably meeting demand. The battery is charging and all services are running normally.";
  }
  if (velocityKwS >= -5 && velocityKwS <= 5) {
    return "The energy balance is holding steady. Nimbus is monitoring and has no reason to change any load.";
  }
  return "Minor imbalance. Nimbus is watching the filtered balance and battery reserve for any sustained decline.";
}

function round(n: number): number {
  return Math.round(n);
}
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
