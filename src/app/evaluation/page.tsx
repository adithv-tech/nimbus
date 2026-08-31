"use client";

import Link from "next/link";
import { useCallback, useMemo, useRef, useState } from "react";
import { BarChart } from "@/components/evaluation/BarChart";
import {
  bestModes,
  CTRL_COLOR,
  CTRL_LABEL,
  EVAL_MODES,
  METRIC_ROWS,
} from "@/components/evaluation/shared";
import {
  runEvaluationStreaming,
  SCENARIO_COUNTS,
  type EvaluationProgress,
  type EvaluationResult,
} from "@/lib/nimbus/evaluation";
import { PROTOTYPE_SCORE_DISCLAIMER } from "@/lib/nimbus/metrics";
import type { SelfTestReport } from "@/lib/nimbus/selftest";
import type { ControllerMode } from "@/lib/nimbus/types";

type Status = "empty" | "loading" | "running" | "aggregating" | "done" | "error";

const EVENT_LABEL: Record<string, string> = {
  storm: "storm",
  cloud_cover: "cloud cover",
  wind_drop: "wind drop",
  tourist_surge: "tourist surge",
  water_emergency: "water emergency",
  compound_crisis: "compound crisis",
};

export default function EvaluationPage() {
  const [count, setCount] = useState<number>(25);
  const [status, setStatus] = useState<Status>("empty");
  const [progress, setProgress] = useState<EvaluationProgress | null>(null);
  const [result, setResult] = useState<EvaluationResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const runningRef = useRef(false);

  const run = useCallback(async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    setStatus("loading");
    setError(null);
    setResult(null);
    setProgress(null);

    // Brief, honest "preparing" beat before the compute loop starts.
    await new Promise((r) => setTimeout(r, 250));
    setStatus("running");

    try {
      const chosen = count;
      const res = await runEvaluationStreaming(chosen, (p) => {
        setProgress(p);
      });
      setStatus("aggregating");
      await new Promise((r) => setTimeout(r, 450));
      setResult(res);
      setStatus("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setStatus("error");
    } finally {
      runningRef.current = false;
    }
  }, [count]);

  return (
    <div className="nb-shell">
      <nav className="eval-nav">
        <Link href="/" className="eval-back">
          ← Live dashboard
        </Link>
      </nav>

      <header className="eval-head">
        <h1 className="eval-title">Controller Evaluation</h1>
        <p className="eval-sub">
          Each controller experiences the same simulated starting conditions and
          disturbances.
        </p>
      </header>

      <FairnessPanel result={result} count={count} />

      <StrategyCards />

      <section className="nb-panel nb-panel-pad eval-runner">
        <h2 className="nb-panel-title">Run Evaluation</h2>
        <div className="eval-controls">
          <div
            className="eval-count"
            role="radiogroup"
            aria-label="Number of scenarios"
          >
            {SCENARIO_COUNTS.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={count === c}
                data-active={count === c}
                className="eval-count-btn"
                disabled={status === "running" || status === "loading"}
                onClick={() => setCount(c)}
              >
                {c}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="btn btn-reset eval-run-btn"
            onClick={run}
            disabled={status === "running" || status === "loading"}
          >
            {status === "running" || status === "loading"
              ? "Evaluating…"
              : `Run ${count} scenarios`}
          </button>
        </div>

        <p className="btn-hint" style={{ textAlign: "left" }}>
          Each scenario runs Naive, Reactive and Nimbus against an identical
          disturbance. All simulation runs as a computational loop — no real-time
          waiting. The label always reflects the count actually run.
        </p>

        {status === "empty" && (
          <div className="eval-state eval-state-empty">
            No evaluation has run yet. Pick a scenario count and press{" "}
            <b>Run</b>. Results below are computed live from simulation telemetry
            — never hardcoded.
          </div>
        )}

        {status === "loading" && (
          <div className="eval-state">Preparing {count} scenarios…</div>
        )}

        {status === "running" && progress && (
          <RunningState progress={progress} />
        )}

        {status === "aggregating" && (
          <div className="eval-state">
            Aggregating metrics across {count} scenarios…
          </div>
        )}

        {status === "error" && (
          <div className="eval-state eval-state-error">
            Evaluation failed: {error}
          </div>
        )}
      </section>

      {status === "done" && result && <Results result={result} />}

      <SelfTestPanel />
    </div>
  );
}

// --------------------------------------------------------------------------

function RunningState({ progress }: { progress: EvaluationProgress }) {
  const pct = progress.total
    ? Math.round((progress.completed / progress.total) * 100)
    : 0;
  const evt = EVENT_LABEL[progress.currentEventType] ?? progress.currentEventType;
  const who = progress.currentController
    ? CTRL_LABEL[progress.currentController]
    : "all three controllers";
  const num = Math.min(progress.completed + 1, progress.total);

  return (
    <div className="eval-state eval-running">
      <div className="eval-progress-msg">
        Scenario {num} of {progress.total} — evaluating {who} during {evt}.
      </div>
      <div className="bar eval-progress-bar">
        <div className="bar-fill" style={{ width: `${pct}%` }} />
      </div>
      <div className="eval-progress-meta">
        <span>{pct}% complete</span>
        <span>
          {progress.completed}/{progress.total} scenarios recorded
        </span>
      </div>
    </div>
  );
}

// --------------------------------------------------------------------------

function FairnessPanel({
  result,
  count,
}: {
  result: EvaluationResult | null;
  count: number;
}) {
  const s = result?.sampleScenario;
  return (
    <section className="nb-panel nb-panel-pad">
      <h2 className="nb-panel-title">Same-Scenario Fairness</h2>
      <p className="eval-fair-lead">
        Every controller receives the same starting battery, solar availability,
        wind availability, resource demand, event type, event severity, event
        duration, recovery behavior, timestep, and random seed. Only the control
        logic differs.
      </p>
      {s ? (
        <dl className="eval-fair-grid">
          <Item k="Scenario seed" v={String(s.randomSeed)} />
          <Item k="Event type" v={EVENT_LABEL[s.eventType] ?? s.eventType} />
          <Item k="Event severity" v={`${s.eventSeverity.toFixed(2)}×`} />
          <Item k="Starting battery" v={`${s.initialBatteryPct}%`} />
          <Item
            k="Event duration"
            v={`${s.eventDurationTicks} ticks (${(
              (s.eventDurationTicks * s.timestepMs) /
              1000
            ).toFixed(0)} s)`}
          />
          <Item k="Recovery speed" v={`${s.recoverySpeed.toFixed(2)}×`} />
          <Item k="Timestep" v={`${s.timestepMs} ms`} />
          <Item
            k="Scenarios evaluated"
            v={String(result?.completedCount ?? count)}
          />
        </dl>
      ) : (
        <p className="btn-hint" style={{ textAlign: "left" }}>
          Scenario details for the first run will appear here once an evaluation
          completes. {count} scenarios currently selected.
        </p>
      )}
    </section>
  );
}

function Item({ k, v }: { k: string; v: string }) {
  return (
    <div className="eval-fair-item">
      <dt>{k}</dt>
      <dd>{v}</dd>
    </div>
  );
}

// --------------------------------------------------------------------------

const STRATEGIES: Array<{ mode: ControllerMode; points: string[] }> = [
  {
    mode: "naive",
    points: [
      "Battery-threshold based",
      "Abrupt response",
      "No trajectory awareness",
    ],
  },
  {
    mode: "reactive",
    points: [
      "Uses battery and current net power",
      "Responds after conditions worsen",
      "Basic hysteresis",
    ],
  },
  {
    mode: "nimbus",
    points: [
      "Detects worsening trajectory early",
      "Prioritizes hospital and water",
      "Smoothly adjusts flexible loads",
      "Restores resources gradually",
    ],
  },
];

function StrategyCards() {
  return (
    <section className="eval-strategy">
      {STRATEGIES.map((s) => (
        <article
          key={s.mode}
          className="nb-panel nb-panel-pad eval-strategy-card"
          style={{ borderTopColor: CTRL_COLOR[s.mode] }}
        >
          <h3 style={{ color: CTRL_COLOR[s.mode] }}>{CTRL_LABEL[s.mode]}</h3>
          <ul>
            {s.points.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </article>
      ))}
    </section>
  );
}

// --------------------------------------------------------------------------

function Results({ result }: { result: EvaluationResult }) {
  const per = result.perController;

  const charts = useMemo(
    () =>
      (
        [
          "criticalUptimePct",
          "waterAvailabilityPct",
          "totalLoadShedKwh",
          "recoveryTimeSec",
        ] as const
      ).map((key) => METRIC_ROWS.find((r) => r.key === key)!),
    [],
  );

  const nimbusWins = METRIC_ROWS.filter((row) => {
    const w = bestModes(row, per);
    return w.has("nimbus") && w.size === 1;
  }).length;

  return (
    <>
      <section className="nb-panel nb-panel-pad">
        <h2 className="nb-panel-title">Controller Comparison</h2>
        <p className="btn-hint" style={{ textAlign: "left" }}>
          Mean values across {result.completedCount} scenarios. Best value in
          each row is highlighted. Nimbus leads outright in {nimbusWins} of{" "}
          {METRIC_ROWS.length} rows — where it does not, the real result is shown
          unchanged.
        </p>
        <div className="eval-table-wrap">
          <table className="eval-table">
            <thead>
              <tr>
                <th>Metric</th>
                {EVAL_MODES.map((m) => (
                  <th key={m} style={{ color: CTRL_COLOR[m] }}>
                    {CTRL_LABEL[m]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {METRIC_ROWS.map((row) => {
                const winners = bestModes(row, per);
                return (
                  <tr key={row.key} data-score={row.key === "score"}>
                    <th scope="row">
                      {row.label}
                      <span className="eval-unit">{row.unit}</span>
                    </th>
                    {EVAL_MODES.map((m) => {
                      const v = row.get(per[m]);
                      return (
                        <td
                          key={m}
                          data-best={winners.has(m)}
                          className="eval-num"
                        >
                          {row.format(v)}
                          {winners.has(m) && (
                            <span className="eval-best-dot" aria-label="best" />
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="nb-panel nb-panel-pad">
        <h2 className="nb-panel-title">Results Charts</h2>
        <div className="eval-charts">
          {charts.map((row) => (
            <BarChart
              key={row.key}
              title={row.label}
              unit={row.unit}
              better={row.better}
              format={row.format}
              data={EVAL_MODES.map((m) => ({
                label: CTRL_LABEL[m],
                value: row.get(per[m]),
                color: CTRL_COLOR[m],
              }))}
            />
          ))}
        </div>
      </section>

      <section className="nb-panel nb-panel-pad">
        <h2 className="nb-panel-title">Prototype Nimbus Score — Breakdown</h2>
        <div className="eval-table-wrap">
          <table className="eval-table">
            <thead>
              <tr>
                <th>Component</th>
                <th>Weight</th>
                {EVAL_MODES.map((m) => (
                  <th key={m} style={{ color: CTRL_COLOR[m] }}>
                    {CTRL_LABEL[m]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {per.nimbus.scoreBreakdown.map((brk) => (
                <tr key={brk.key}>
                  <th scope="row">{brk.label}</th>
                  <td className="eval-num">
                    {brk.weight ? `${Math.round(brk.weight * 100)}%` : "penalty"}
                  </td>
                  {EVAL_MODES.map((m) => {
                    const cell = per[m].scoreBreakdown.find(
                      (x) => x.key === brk.key,
                    );
                    return (
                      <td key={m} className="eval-num">
                        {cell ? `${cell.contribution.toFixed(1)} pts` : "—"}
                      </td>
                    );
                  })}
                </tr>
              ))}
              <tr data-score>
                <th scope="row">Total prototype score</th>
                <td className="eval-num">100%</td>
                {EVAL_MODES.map((m) => (
                  <td key={m} className="eval-num">
                    {per[m].score.toFixed(1)} / 100
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
        <p className="eval-disclaimer">{PROTOTYPE_SCORE_DISCLAIMER}</p>
      </section>

      <SaveRunPanel result={result} />
    </>
  );
}

// --------------------------------------------------------------------------

function SaveRunPanel({ result }: { result: EvaluationResult }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      const res = await fetch("/api/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          controller_mode: "evaluation",
          event_type: null,
          final_battery_pct: result.perController.nimbus.minBatteryPct,
          result_summary: `evaluation · ${result.completedCount} scenarios · nimbus score ${result.perController.nimbus.score}`,
          telemetry_json: {
            baseSeed: result.baseSeed,
            weights: result.weights,
            perController: result.perController,
          },
        }),
      });
      const data = await res.json();
      setMsg(
        data.persisted
          ? `Saved run ${data.id ?? ""}`.trim()
          : `Cloud persistence is not configured for this demo — ${
              data.reason ?? "not configured"
            }`,
      );
    } catch {
      setMsg("Cloud persistence is not configured for this demo — request failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="nb-panel nb-panel-pad">
      <h2 className="nb-panel-title">Save Run (optional)</h2>
      <button
        type="button"
        className="btn btn-reset"
        onClick={save}
        disabled={saving}
      >
        {saving ? "Saving…" : "Save run to Supabase"}
      </button>
      <p className="btn-hint" style={{ textAlign: "left" }}>
        {msg ??
          "Optional. Persists the summary JSON only if Supabase server env vars are set; otherwise you get a clear message and the app keeps working."}
      </p>
    </section>
  );
}

// --------------------------------------------------------------------------

function SelfTestPanel() {
  const [report, setReport] = useState<SelfTestReport | null>(null);
  const [running, setRunning] = useState(false);

  async function runTests() {
    setRunning(true);
    try {
      const res = await fetch("/api/selftest");
      setReport((await res.json()) as SelfTestReport);
    } catch {
      setReport({
        passed: false,
        total: 0,
        failures: 1,
        tests: [{ name: "request", passed: false, detail: "self-test request failed" }],
        ranAtIso: new Date().toISOString(),
      });
    } finally {
      setRunning(false);
    }
  }

  return (
    <section className="nb-panel nb-panel-pad">
      <h2 className="nb-panel-title">Self-Tests</h2>
      <button
        type="button"
        className="btn btn-reset"
        onClick={runTests}
        disabled={running}
      >
        {running ? "Running…" : "Run self-tests"}
      </button>
      {report && (
        <div className="eval-selftest">
          <div
            className={`eval-selftest-head ${
              report.passed ? "sev-stable" : "sev-critical"
            }`}
          >
            {report.passed
              ? `All ${report.total} checks passed`
              : `${report.failures} of ${report.total} checks failed`}
          </div>
          <ul>
            {report.tests.map((t) => (
              <li key={t.name} className={t.passed ? "sev-stable" : "sev-critical"}>
                <span>{t.passed ? "PASS" : "FAIL"}</span> {t.name}
                {!t.passed && <em> — {t.detail}</em>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
