// ============================================================================
// PD-style desalination controller
// ============================================================================
//
//   error      = targetNetPowerKw - filteredNetPowerKw
//   derivative = (error - prevError) / dtSeconds        // same error term
//   output%    = clamp( 100 - Kp*error - Kd*derivative , minOutputPct , 100 )
//
// A positive error means the island is short of its net-power target, so the
// plant throttles down; the derivative term damps the response so the output
// walks down smoothly (100 → 88 → 74 → 62 …) instead of slamming to zero.
// Every change is additionally rate-limited by maxStepPct per tick.
// ============================================================================

import { DT_SECONDS, TUNABLES } from "./config";
import type { DesalControl } from "./types";

export class DesalPDController {
  private prevError = 0;
  private output = 100;
  private primed = false;

  reset(): void {
    this.prevError = 0;
    this.output = 100;
    this.primed = false;
  }

  /** Current output without advancing (used for snapshots). */
  peek(): number {
    return this.output;
  }

  step(filteredNetPowerKw: number): DesalControl {
    const { targetNetPowerKw, kp, kd, minOutputPct, maxOutputPct, maxStepPct } =
      TUNABLES.desal;

    const error = targetNetPowerKw - filteredNetPowerKw;
    const derivative = this.primed
      ? (error - this.prevError) / DT_SECONDS
      : 0;
    this.prevError = error;
    this.primed = true;

    const desired = clamp(
      100 - kp * error - kd * derivative,
      minOutputPct,
      maxOutputPct,
    );

    // Rate-limit the change so 100% → 0% can never happen in one step.
    const delta = clamp(desired - this.output, -maxStepPct, maxStepPct);
    this.output = clamp(this.output + delta, minOutputPct, maxOutputPct);

    return {
      targetNetPowerKw,
      error: Math.round(error),
      derivative: Math.round(derivative * 100) / 100,
      outputPct: Math.round(this.output * 10) / 10,
    };
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
