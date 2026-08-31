"use client";

import { useState } from "react";
import type { IslandState } from "@/lib/nimbus/types";
import { headlineFor } from "@/lib/nimbus/explainability";
import {
  severityClass,
  severityText,
  trajectoryClass,
  trajectoryText,
} from "./presentation";

export function WhyNimbusActed({ state }: { state: IslandState }) {
  const decision = state.latestDecision;
  const [ai, setAi] = useState<{ text: string; source: string } | null>(null);
  const [loading, setLoading] = useState(false);

  async function enhance() {
    if (!decision) return;
    setLoading(true);
    try {
      const res = await fetch("/api/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          controllerMode: state.controllerMode,
          severity: decision.severity,
          trajectory: decision.trajectory,
          action: decision.action,
          reasonCode: decision.reasonCode,
          protectedResource: decision.protectedResource,
          reducedResource: decision.reducedResource,
          batteryPct: state.batteryPct,
          filteredNetPowerKw: state.signals.filteredNetPowerKw,
          velocityKwS: state.signals.velocityKwS,
          fallbackExplanation: decision.explanation,
          fallbackExpectedOutcome: decision.expectedOutcome,
        }),
      });
      const data = await res.json();
      setAi({ text: data.explanation || decision.explanation, source: data.source ?? "fallback" });
    } catch {
      setAi({ text: decision.explanation, source: "fallback" });
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="nb-panel nb-panel-pad">
      <h2 className="nb-panel-title">Why Nimbus Acted</h2>

      <div className="why">
        <p className="why-headline">{headlineFor(state)}</p>

        {decision ? (
          <>
            <div className="why-action">
              <span className="pulse">◆</span>
              {decision.action}
            </div>

            <div className="why-tags">
              <span className={`why-tag ${severityClass[decision.severity]}`}>
                Severity · {severityText[decision.severity]}
              </span>
              <span className={`why-tag ${trajectoryClass[decision.trajectory]}`}>
                Trajectory · {trajectoryText[decision.trajectory]}
              </span>
            </div>

            <p className="why-block">
              <span>Reason</span>
              {ai ? ai.text : decision.explanation}
              {ai && (
                <em className="why-src">
                  {ai.source === "groq" ? "Groq-enhanced" : "deterministic fallback"}
                </em>
              )}
            </p>

            <div className="why-kv">
              <div>
                <span>Protected</span>
                {decision.protectedResource}
              </div>
              <div>
                <span>Reduced / throttled / shed</span>
                {decision.reducedResource ?? "None"}
              </div>
            </div>

            <p className="why-block">
              <span>Expected outcome</span>
              {decision.expectedOutcome}
            </p>

            {decision.resourceUpdates.length > 0 && (
              <ul className="why-updates">
                {decision.resourceUpdates.map((u) => (
                  <li key={u.id}>
                    <em>{u.id}</em>
                    <span>
                      {u.fromPct}% → {u.toPct}%
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <div className="why-foot">
              <code className="why-code">{decision.reasonCode}</code>
              <button
                type="button"
                className="why-ai"
                onClick={enhance}
                disabled={loading}
              >
                {loading ? "Enhancing…" : "Enhance with AI"}
              </button>
            </div>
          </>
        ) : (
          <p className="why-block">
            Energy supply is meeting island demand. All services are operating
            normally. The controller is monitoring generation, demand, the
            filtered energy balance, and battery reserve every 250&nbsp;ms and
            will act automatically if a shortfall develops.
          </p>
        )}
      </div>
    </section>
  );
}
