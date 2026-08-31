// ============================================================================
// Deterministic self-tests
// ============================================================================
//
// Pure functions, no test runner required. Exercised from /api/selftest and
// from the evaluation page. Each test returns a pass/fail plus a short detail
// string so failures are legible in a demo setting.
// ============================================================================

import { TUNABLES } from "./config";
import { runEvaluation } from "./evaluation";
import {
  generateScenario,
  ScenarioEngine,
  validateScenario,
  type ScenarioConfig,
} from "./scenario";
import { NimbusSimulation } from "./simulation";
import type { ControllerMode } from "./types";

export interface SelfTest {
  name: string;
  passed: boolean;
  detail: string;
}

export interface SelfTestReport {
  passed: boolean;
  total: number;
  failures: number;
  tests: SelfTest[];
  ranAtIso: string;
}

const MODES: ControllerMode[] = ["naive", "reactive", "nimbus"];

/** A deliberately harsh scenario used to stress the control paths. */
function harshScenario(): ScenarioConfig {
  const base = generateScenario(12345, 0);
  return {
    ...base,
    initialBatteryPct: 40,
    solarAvailability: 0.7,
    windAvailability: 0.65,
    eventType: "compound_crisis",
    eventSeverity: 1.4,
    eventDurationTicks: 170,
    demandSpikeKw: 600,
    recoverySpeed: 1.2,
  };
}

function test(name: string, fn: () => string | null): SelfTest {
  try {
    const detail = fn();
    return detail === null
      ? { name, passed: true, detail: "ok" }
      : { name, passed: false, detail };
  } catch (err) {
    return {
      name,
      passed: false,
      detail: err instanceof Error ? err.message : String(err),
    };
  }
}

export function runSelfTests(): SelfTestReport {
  const tests: SelfTest[] = [];

  tests.push(
    test("Battery stays within 0-100% for every controller", () => {
      const cfg = harshScenario();
      for (const mode of MODES) {
        const tele = new ScenarioEngine(cfg, mode).run();
        for (const t of tele) {
          if (t.batteryPct < 0 || t.batteryPct > 100) {
            return `${mode}: battery ${t.batteryPct}% at tick ${t.tick}`;
          }
        }
      }
      return null;
    }),
  );

  tests.push(
    test("Resource operating percentages stay within 0-100%", () => {
      const cfg = harshScenario();
      for (const mode of MODES) {
        const tele = new ScenarioEngine(cfg, mode).run();
        for (const t of tele) {
          for (const r of t.resources) {
            if (r.operatingPct < 0 || r.operatingPct > 100) {
              return `${mode}: ${r.id} at ${r.operatingPct}% (tick ${t.tick})`;
            }
          }
        }
      }
      return null;
    }),
  );

  tests.push(
    test("Hospital is never automatically shed", () => {
      const cfg = harshScenario();
      for (const mode of MODES) {
        const tele = new ScenarioEngine(cfg, mode).run();
        for (const t of tele) {
          const h = t.resources.find((r) => r.id === "hospital")!;
          if (h.operatingPct < 99.5 || (h.state !== "protected" && h.state !== "normal")) {
            return `${mode}: hospital ${h.operatingPct}% / ${h.state} at tick ${t.tick}`;
          }
        }
      }
      return null;
    }),
  );

  tests.push(
    test("Resort reduces/sheds before Residential under shortage (Nimbus)", () => {
      const tele = new ScenarioEngine(harshScenario(), "nimbus").run();
      let resortTick = -1;
      let residentialTick = -1;
      for (const t of tele) {
        const resort = t.resources.find((r) => r.id === "resort")!;
        const res = t.resources.find((r) => r.id === "residential")!;
        if (resortTick < 0 && resort.operatingPct < 99) resortTick = t.tick;
        if (residentialTick < 0 && res.operatingPct < 99) residentialTick = t.tick;
      }
      if (residentialTick < 0) return null; // residential never trimmed — fine
      if (resortTick < 0) return "residential trimmed but resort never was";
      return resortTick <= residentialTick
        ? null
        : `resort trimmed at ${resortTick}, residential earlier at ${residentialTick}`;
    }),
  );

  tests.push(
    test("Desalination never drops below its configured minimum (Nimbus)", () => {
      const floor = TUNABLES.desal.minOutputPct - 0.5;
      const tele = new ScenarioEngine(harshScenario(), "nimbus").run();
      for (const t of tele) {
        if (t.desalOutputPct < floor) {
          return `desal ${t.desalOutputPct}% < ${TUNABLES.desal.minOutputPct}% at tick ${t.tick}`;
        }
      }
      return null;
    }),
  );

  tests.push(
    test("Same scenario seed produces the same result", () => {
      const a = new ScenarioEngine(generateScenario(999, 0), "nimbus").run();
      const b = new ScenarioEngine(generateScenario(999, 0), "nimbus").run();
      if (a.length !== b.length) return "telemetry length differs";
      for (let i = 0; i < a.length; i += 1) {
        if (
          a[i].batteryPct !== b[i].batteryPct ||
          a[i].netPowerKw !== b[i].netPowerKw ||
          a[i].desalOutputPct !== b[i].desalOutputPct
        ) {
          return `divergence at tick ${a[i].tick}`;
        }
      }
      return null;
    }),
  );

  tests.push(
    test("Generated scenarios are always valid", () => {
      for (let i = 0; i < 40; i += 1) {
        const problems = validateScenario(generateScenario(1000 + i * 7, i));
        if (problems.length) return `seed ${1000 + i * 7}: ${problems.join(", ")}`;
      }
      return null;
    }),
  );

  tests.push(
    test("Evaluation runs without errors (10 scenarios)", () => {
      const result = runEvaluation(10);
      if (result.completedCount !== 10) return `completed ${result.completedCount}/10`;
      for (const mode of MODES) {
        const m = result.perController[mode];
        if (!Number.isFinite(m.score)) return `${mode} score is not finite`;
      }
      return null;
    }),
  );

  tests.push(
    test("Reset returns a valid stable state (repeatable)", () => {
      const sim = new NimbusSimulation("nimbus");
      for (let round = 0; round < 3; round += 1) {
        sim.triggerEvent("storm");
        for (let i = 0; i < 120; i += 1) sim.step();
        sim.reset();
        const s = sim.snapshot();
        if (s.batteryPct < 0 || s.batteryPct > 100) return `battery ${s.batteryPct}%`;
        if (s.severity !== "stable") return `severity ${s.severity} after reset`;
        if (s.resources.some((r) => r.operatingPct < 99.5)) {
          return "a resource is below 100% after reset";
        }
      }
      return null;
    }),
  );

  tests.push(
    test("Evaluation results are computed, not fixed", () => {
      const a = runEvaluation(10, undefined, 111);
      const b = runEvaluation(10, undefined, 222);
      const sameNimbus = a.perController.nimbus.score === b.perController.nimbus.score;
      const seedsVary = a.scenarios.some(
        (s, i) => s.config.randomSeed !== b.scenarios[i].config.randomSeed,
      );
      if (sameNimbus) return "two different seed sets produced an identical Nimbus score";
      if (!seedsVary) return "scenario seeds did not vary between runs";
      return null;
    }),
  );

  const failures = tests.filter((t) => !t.passed).length;
  return {
    passed: failures === 0,
    total: tests.length,
    failures,
    tests,
    ranAtIso: new Date().toISOString(),
  };
}
