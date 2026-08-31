"use client";

import { useState } from "react";
import { useNimbus } from "@/hooks/useNimbus";
import { Header } from "./Header";
import { Hero } from "./Hero";
import { EnergyFlow } from "./EnergyFlow";
import { ControllerSelector } from "./ControllerSelector";
import { EnergyOverview } from "./EnergyOverview";
import { ResourceGrid } from "./ResourceGrid";
import { StabilityPanel } from "./StabilityPanel";
import { WhyNimbusActed } from "./WhyNimbusActed";
import { EventControls } from "./EventControls";

export function Dashboard() {
  const { state, history, setController, triggerEvent, reset } = useNimbus();
  const [persist, setPersist] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function saveRun() {
    setSaving(true);
    try {
      const res = await fetch("/api/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          controller_mode: state.controllerMode,
          event_type: state.activeEvent,
          final_battery_pct: state.batteryPct,
          result_summary: `${state.controllerMode} · severity ${state.severity} · trajectory ${state.trajectory} · battery ${state.batteryPct}%`,
          telemetry_json: {
            tick: state.tick,
            signals: state.signals,
            desal: state.desal,
            resources: state.resources.map((r) => ({
              id: r.id,
              operatingPct: r.operatingPct,
              state: r.state,
            })),
          },
        }),
      });
      const data = await res.json();
      setPersist(
        data.persisted
          ? `Saved run ${data.id ?? ""}`.trim()
          : `Persistence unavailable — ${data.reason ?? "not configured"}`,
      );
    } catch {
      setPersist("Persistence unavailable — request failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="nb-shell">
      <Header state={state} onController={setController} onReset={reset} />

      <Hero state={state} />

      <EnergyFlow state={state} />

      <div className="nb-grid nb-grid-main">
        <div className="nb-stack">
          <EnergyOverview state={state} history={history} />
          <ResourceGrid state={state} />
        </div>

        <aside className="nb-stack">
          <ControllerSelector active={state.controllerMode} onChange={setController} />
          <StabilityPanel state={state} />
          <WhyNimbusActed state={state} />
          <EventControls state={state} onEvent={triggerEvent} onReset={reset} />

          <section className="nb-panel nb-panel-pad">
            <h2 className="nb-panel-title">Persistence</h2>
            <button
              type="button"
              className="btn btn-reset"
              onClick={saveRun}
              disabled={saving}
            >
              {saving ? "Saving…" : "Save run to Supabase"}
            </button>
            <p className="btn-hint">
              {persist ??
                "Optional. Works only if Supabase server env vars are set; otherwise you get a clear “persistence unavailable” response and the app keeps running."}
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}
