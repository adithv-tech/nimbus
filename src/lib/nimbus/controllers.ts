// ============================================================================
// Nimbus controllers
// ============================================================================
//
// Three interchangeable controllers, all consuming the same context so the
// dashboard can compare them fairly:
//
//   naive     — battery percentage only, abrupt, no signals, no PD
//   reactive  — battery % + raw net power + basic hysteresis
//   nimbus    — filtered velocity/acceleration early warning + PD desalination
//               + a full shed → cooldown → restoring → normal state machine
//
// The stability signals (filtered balance, velocity, acceleration, severity,
// trajectory) are computed once in the simulation and handed to every
// controller. Only Nimbus is allowed to act on them.
// ============================================================================

import { RESOURCE_CONFIG, TUNABLES } from "./config";
import { DesalPDController } from "./pd";
import {
  EXPLANATION_TEMPLATES,
  REASON_CODES,
  type ReasonCode,
} from "./explainability";
import type {
  ControllerMode,
  Decision,
  DesalControl,
  IslandResource,
  ResourceId,
  ResourceState,
  Severity,
  Trajectory,
} from "./types";

export interface ControllerContext {
  tick: number;
  netPowerKw: number;
  filteredNetPowerKw: number;
  batteryPct: number;
  velocityKwS: number;
  accelerationKwS2: number;
  severity: Severity;
  trajectory: Trajectory;
  activeEventLabel: string | null;
  resources: IslandResource[];
}

export interface ControllerResult {
  resources: IslandResource[];
  decision: Decision | null;
  desal: DesalControl;
}

export interface Controller {
  readonly mode: ControllerMode;
  step(ctx: ControllerContext): ControllerResult;
  reset(): void;
}

// --- shared helpers -------------------------------------------------------

const DESAL_MAX = RESOURCE_CONFIG.find((r) => r.id === "desalination")!.maxDemandKw;

function glide(current: number, target: number, maxStep: number): number {
  if (current < target) return Math.min(target, current + maxStep);
  if (current > target) return Math.max(target, current - maxStep);
  return current;
}

function withDemand(r: IslandResource, operatingPct: number, state: ResourceState): IslandResource {
  const pct = Math.round(operatingPct * 10) / 10;
  return {
    ...r,
    operatingPct: pct,
    currentDemandKw: Math.round((pct / 100) * r.maxDemandKw),
    state,
  };
}

function passiveDesal(filteredNetPowerKw: number): DesalControl {
  return {
    targetNetPowerKw: TUNABLES.desal.targetNetPowerKw,
    error: Math.round(TUNABLES.desal.targetNetPowerKw - filteredNetPowerKw),
    derivative: 0,
    outputPct: 100,
  };
}

function buildDecision(
  reasonCode: ReasonCode,
  ctx: ControllerContext,
  reducedResource: string | null,
  updates: Decision["resourceUpdates"],
): Decision {
  const tpl = EXPLANATION_TEMPLATES[reasonCode];
  return {
    action: tpl.action,
    reasonCode,
    explanation: tpl.explanation,
    expectedOutcome: tpl.expectedOutcome,
    severity: ctx.severity,
    trajectory: ctx.trajectory,
    protectedResource: "Hospital",
    reducedResource,
    resourceUpdates: updates,
  };
}

function diffUpdates(
  before: IslandResource[],
  after: IslandResource[],
): Decision["resourceUpdates"] {
  const updates: Decision["resourceUpdates"] = [];
  for (const a of after) {
    const b = before.find((x) => x.id === a.id)!;
    if (Math.abs(a.operatingPct - b.operatingPct) >= 1 || a.state !== b.state) {
      updates.push({
        id: a.id,
        fromPct: Math.round(b.operatingPct),
        toPct: Math.round(a.operatingPct),
        state: a.state,
      });
    }
  }
  return updates;
}

const LABEL: Record<ResourceId, string> = {
  hospital: "Hospital",
  desalination: "Desalination",
  residential: "Residential grid",
  resort: "Resort district",
};

// ============================================================================
// Naive controller — battery percentage only
// ============================================================================

class NaiveController implements Controller {
  readonly mode = "naive" as const;
  private signature = "";

  reset(): void {
    this.signature = "";
  }

  step(ctx: ControllerContext): ControllerResult {
    const { naive } = TUNABLES;
    const battery = ctx.batteryPct;

    let resortTarget = 100;
    let residentialTarget = 100;
    let reason: ReasonCode = REASON_CODES.ALL_NOMINAL;

    if (battery < naive.residentialReducePct) {
      resortTarget = naive.resortReducedPct;
      residentialTarget = naive.residentialReducedPct;
      reason = REASON_CODES.RESIDENTIAL_REDUCED;
    } else if (battery < naive.resortSheddingPct) {
      resortTarget = naive.resortReducedPct;
      reason = REASON_CODES.RESORT_REDUCED;
    } else if (battery < naive.restoreAbovePct) {
      // Dead band: hold whatever we were doing (avoids buzzing on the line).
      const prevResort = ctx.resources.find((r) => r.id === "resort")!;
      const prevResidential = ctx.resources.find((r) => r.id === "residential")!;
      resortTarget = prevResort.operatingPct < 100 ? naive.resortReducedPct : 100;
      residentialTarget =
        prevResidential.operatingPct < 100 ? naive.residentialReducedPct : 100;
      reason =
        residentialTarget < 100
          ? REASON_CODES.RESIDENTIAL_REDUCED
          : resortTarget < 100
            ? REASON_CODES.RESORT_REDUCED
            : REASON_CODES.RECOVERY;
    }

    // Abrupt: snap straight to the target, no glide.
    const before = ctx.resources;
    const resources = ctx.resources.map((r) => {
      if (r.id === "hospital") return withDemand(r, 100, "protected");
      if (r.id === "desalination") return withDemand(r, 100, "normal");
      if (r.id === "resort") {
        return withDemand(
          r,
          resortTarget,
          resortTarget < 100 ? "reduced" : "normal",
        );
      }
      return withDemand(
        r,
        residentialTarget,
        residentialTarget < 100 ? "reduced" : "normal",
      );
    });

    const signature = `${reason}:${resortTarget}:${residentialTarget}`;
    let decision: Decision | null = null;
    if (signature !== this.signature) {
      this.signature = signature;
      const reduced =
        reason === REASON_CODES.RESIDENTIAL_REDUCED
          ? LABEL.residential
          : reason === REASON_CODES.RESORT_REDUCED
            ? LABEL.resort
            : null;
      decision = buildDecision(reason, ctx, reduced, diffUpdates(before, resources));
    }

    return { resources, decision, desal: passiveDesal(ctx.filteredNetPowerKw) };
  }
}

// ============================================================================
// Reactive controller — battery % + net power + basic hysteresis
// ============================================================================

class ReactiveController implements Controller {
  readonly mode = "reactive" as const;
  private battWindow: number[] = [];
  private resortReduced = false;
  private residentialReduced = false;
  private signature = "";

  reset(): void {
    this.battWindow = [];
    this.resortReduced = false;
    this.residentialReduced = false;
    this.signature = "";
  }

  step(ctx: ControllerContext): ControllerResult {
    const { reactive } = TUNABLES;
    const battery = ctx.batteryPct;

    this.battWindow.push(battery);
    if (this.battWindow.length > reactive.windowTicks) this.battWindow.shift();
    const declining =
      this.battWindow.length >= reactive.windowTicks &&
      this.battWindow[this.battWindow.length - 1] - this.battWindow[0] <
        reactive.decliningDeltaPct;
    const rising =
      this.battWindow.length >= 3 &&
      this.battWindow[this.battWindow.length - 1] - this.battWindow[0] > 0;

    const deficit = ctx.netPowerKw < reactive.deficitNetKw;
    const canRestore =
      ctx.netPowerKw > reactive.restoreNetKw &&
      rising &&
      battery > reactive.restoreAbovePct;

    // Hysteresis: enter on (deficit AND declining AND low battery), exit only
    // once net power is comfortably positive and reserve is climbing.
    if (deficit && declining && battery < reactive.resortReducePct) {
      this.resortReduced = true;
    } else if (canRestore) {
      this.resortReduced = false;
    }

    if (
      this.resortReduced &&
      deficit &&
      declining &&
      battery < reactive.residentialReducePct
    ) {
      this.residentialReduced = true;
    } else if (canRestore) {
      this.residentialReduced = false;
    }

    const resortTarget = this.resortReduced ? reactive.resortReducedTargetPct : 100;
    const residentialTarget = this.residentialReduced
      ? reactive.residentialReducedTargetPct
      : 100;

    const before = ctx.resources;
    const resources = ctx.resources.map((r) => {
      if (r.id === "hospital") return withDemand(r, 100, "protected");
      if (r.id === "desalination") return withDemand(r, 100, "normal");
      const target = r.id === "resort" ? resortTarget : residentialTarget;
      const next = glide(r.operatingPct, target, reactive.glidePct);
      let state: ResourceState = "normal";
      if (target < 100) state = "reduced";
      else if (next < 99.5) state = "restoring";
      return withDemand(r, next, state);
    });

    let reason: ReasonCode = REASON_CODES.ALL_NOMINAL;
    let reduced: string | null = null;
    if (this.residentialReduced) {
      reason = REASON_CODES.RESIDENTIAL_REDUCED;
      reduced = LABEL.residential;
    } else if (this.resortReduced) {
      reason = REASON_CODES.RESORT_REDUCED;
      reduced = LABEL.resort;
    } else if (resources.some((r) => r.state === "restoring")) {
      reason = REASON_CODES.RECOVERY;
    }

    const signature = `${reason}:${this.resortReduced}:${this.residentialReduced}`;
    let decision: Decision | null = null;
    if (signature !== this.signature) {
      this.signature = signature;
      decision = buildDecision(reason, ctx, reduced, diffUpdates(before, resources));
    }

    return { resources, decision, desal: passiveDesal(ctx.filteredNetPowerKw) };
  }
}

// ============================================================================
// Nimbus controller — early-warning + PD desalination + full hysteresis
// ============================================================================

type Tier = "nominal" | "trim_resort" | "shed_resort" | "trim_residential";
const TIER_ORDER: Tier[] = [
  "nominal",
  "trim_resort",
  "shed_resort",
  "trim_residential",
];
const tierRank = (t: Tier) => TIER_ORDER.indexOf(t);

type SmState = "normal" | "shed" | "cooldown" | "restoring";
interface ResourceSM {
  state: SmState;
  cooldownLeft: number;
  recoveryStreak: number;
}
const freshSM = (): ResourceSM => ({
  state: "normal",
  cooldownLeft: 0,
  recoveryStreak: 0,
});

class NimbusController implements Controller {
  readonly mode = "nimbus" as const;
  private pd = new DesalPDController();
  private resortSM = freshSM();
  private residentialSM = freshSM();
  private prevDesalOutput = 100;
  private signature = "";

  reset(): void {
    this.pd.reset();
    this.resortSM = freshSM();
    this.residentialSM = freshSM();
    this.prevDesalOutput = 100;
    this.signature = "";
  }

  private decideTier(ctx: ControllerContext): { tier: Tier; early: boolean } {
    const { tier, tierNet, actEarlyOnTrajectory } = TUNABLES.nimbus;
    const b = ctx.batteryPct;
    const f = ctx.filteredNetPowerKw;

    let base: Tier = "nominal";
    if (b <= tier.trimResidentialPct || f < tierNet.trimResidentialKw) {
      base = "trim_residential";
    } else if (b <= tier.shedResortPct || f < tierNet.shedResortKw) {
      base = "shed_resort";
    } else if (b <= tier.trimResortPct || f < tierNet.trimResortKw) {
      base = "trim_resort";
    }

    // Act early: if the trajectory is sharply worsening, escalate one tier
    // before the battery threshold would otherwise trigger it — but never when
    // the island is clearly healthy (comfortable reserve AND a solid surplus).
    const clearlyHealthy = b > 60 && f > 350;
    const worsening =
      !clearlyHealthy &&
      (actEarlyOnTrajectory as readonly string[]).includes(ctx.trajectory) &&
      ctx.velocityKwS < TUNABLES.trajectory.deterioratingVelocityKwS;
    if (worsening) {
      const bumped = TIER_ORDER[Math.min(TIER_ORDER.length - 1, tierRank(base) + 1)];
      return { tier: bumped, early: bumped !== base };
    }
    return { tier: base, early: false };
  }

  private advanceSM(
    sm: ResourceSM,
    wantReduced: boolean,
    healthy: boolean,
    staggerReady: boolean,
  ): void {
    const R = TUNABLES.restoration;
    if (wantReduced) {
      sm.state = "shed";
      sm.cooldownLeft = R.cooldownTicks;
      sm.recoveryStreak = 0;
      return;
    }
    switch (sm.state) {
      case "shed":
        sm.state = "cooldown";
        sm.cooldownLeft = R.cooldownTicks;
        sm.recoveryStreak = 0;
        break;
      case "cooldown":
        sm.cooldownLeft = Math.max(0, sm.cooldownLeft - 1);
        sm.recoveryStreak = healthy ? sm.recoveryStreak + 1 : 0;
        if (
          sm.cooldownLeft === 0 &&
          sm.recoveryStreak >= R.sustainedRecoveryTicks &&
          staggerReady
        ) {
          sm.state = "restoring";
        }
        break;
      case "restoring":
        // Only a *real* deficit (handled by the wantReduced branch above)
        // re-sheds. A single noisy dip must not throw us back — that would be
        // exactly the shed/restore flapping the hysteresis exists to prevent.
        break;
      case "normal":
        break;
    }
  }

  step(ctx: ControllerContext): ControllerResult {
    const { nimbus } = TUNABLES;
    const R = TUNABLES.restoration;
    const before = ctx.resources;

    // --- PD desalination (runs every tick) -----------------------------
    const desal = this.pd.step(ctx.filteredNetPowerKw);

    // --- Escalation tier --------------------------------------------
    const { tier, early } = this.decideTier(ctx);
    const wantResort = tierRank(tier) >= tierRank("trim_resort");
    const wantResidential = tierRank(tier) >= tierRank("trim_residential");

    const healthy =
      ctx.filteredNetPowerKw > R.healthyNetKw &&
      ctx.batteryPct > R.healthyBatteryPct;

    // Reverse-priority staggering: desal recovers first (PD), then residential,
    // then resort. A resource only enters "restoring" once the upstream one is
    // most of the way back.
    const residentialStaggerReady = desal.outputPct >= R.staggerAbovePct;
    const resortCurrent = ctx.resources.find((r) => r.id === "resort")!;
    const residentialCurrent = ctx.resources.find(
      (r) => r.id === "residential",
    )!;
    const resortStaggerReady =
      residentialCurrent.operatingPct >= R.staggerAbovePct;

    this.advanceSM(this.residentialSM, wantResidential, healthy, residentialStaggerReady);
    this.advanceSM(this.resortSM, wantResort, healthy, resortStaggerReady);

    // --- Resolve operating targets --------------------------------
    const resortTarget =
      this.resortSM.state === "shed" || this.resortSM.state === "cooldown"
        ? nimbus.trimResortTargetPct
        : 100;
    const residentialTarget =
      this.residentialSM.state === "shed" ||
      this.residentialSM.state === "cooldown"
        ? nimbus.trimResidentialTargetPct
        : 100;

    const resortStep =
      this.resortSM.state === "restoring" ? R.restoreGlidePct : nimbus.glidePct;
    const residentialStep =
      this.residentialSM.state === "restoring"
        ? R.restoreGlidePct
        : nimbus.glidePct;

    const smToState = (sm: ResourceSM, target: number, opPct: number): ResourceState => {
      if (sm.state === "restoring") return "restoring";
      if (sm.state === "cooldown") return "cooldown";
      if (target < 100 || opPct < 99.5) return "reduced";
      return "normal";
    };

    const resources = ctx.resources.map((r) => {
      if (r.id === "hospital") return withDemand(r, 100, "protected");
      if (r.id === "desalination") {
        const climbing = desal.outputPct > this.prevDesalOutput + 0.05;
        let state: ResourceState = "normal";
        if (desal.outputPct < 99) state = climbing ? "restoring" : "throttled";
        return withDemand(r, desal.outputPct, state);
      }
      if (r.id === "resort") {
        const next = glide(resortCurrent.operatingPct, resortTarget, resortStep);
        return withDemand(r, next, smToState(this.resortSM, resortTarget, next));
      }
      const next = glide(
        residentialCurrent.operatingPct,
        residentialTarget,
        residentialStep,
      );
      return withDemand(
        r,
        next,
        smToState(this.residentialSM, residentialTarget, next),
      );
    });
    this.prevDesalOutput = desal.outputPct;

    // Restoration complete → return to normal once fully back to 100%.
    for (const [sm, id] of [
      [this.resortSM, "resort"],
      [this.residentialSM, "residential"],
    ] as const) {
      if (sm.state === "restoring") {
        const out = resources.find((r) => r.id === id)!;
        if (out.operatingPct >= 99.5) {
          sm.state = "normal";
          out.state = "normal";
        }
      }
    }

    // --- Reason code + decision ---------------------------------
    let reason: ReasonCode;
    let reduced: string | null = null;
    if (early && tier !== "nominal") {
      reason = REASON_CODES.EARLY_ACTION;
      reduced = tier === "trim_residential" ? LABEL.residential : LABEL.resort;
    } else if (tier === "trim_residential") {
      reason = REASON_CODES.RESIDENTIAL_REDUCED;
      reduced = LABEL.residential;
    } else if (tier === "shed_resort") {
      reason = REASON_CODES.RESORT_SHED;
      reduced = LABEL.resort;
    } else if (tier === "trim_resort") {
      reason = REASON_CODES.RESORT_REDUCED;
      reduced = LABEL.resort;
    } else if (
      this.resortSM.state !== "normal" ||
      this.residentialSM.state !== "normal"
    ) {
      reason = REASON_CODES.RECOVERY;
    } else if (desal.outputPct < 99) {
      reason = REASON_CODES.DESAL_THROTTLED;
      reduced = LABEL.desalination;
    } else {
      reason = REASON_CODES.ALL_NOMINAL;
    }

    const desalBand =
      desal.outputPct >= 99 ? "full" : desal.outputPct <= 60 ? "low" : "mid";
    const signature = `${reason}:${tier}:${this.resortSM.state}:${this.residentialSM.state}:${desalBand}`;
    let decision: Decision | null = null;
    if (signature !== this.signature) {
      this.signature = signature;
      decision = buildDecision(reason, ctx, reduced, diffUpdates(before, resources));
    }

    return { resources, decision, desal };
  }
}

// ============================================================================
// Factory
// ============================================================================

export function createController(mode: ControllerMode): Controller {
  switch (mode) {
    case "naive":
      return new NaiveController();
    case "reactive":
      return new ReactiveController();
    case "nimbus":
      return new NimbusController();
  }
}

export { DESAL_MAX };
