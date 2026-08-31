import type { IslandState } from "@/lib/nimbus/types";
import { statusSentence } from "@/lib/nimbus/derive";
import { controllerLabel, severityClass } from "./presentation";
import { IslandModel3D } from "./IslandModel3D";

export function Hero({ state }: { state: IslandState }) {
  return (
    <section className={`nb-hero ${severityClass[state.severity]}`}>
      <div className="nb-hero-art">
        <IslandModel3D />
      </div>

      <div className="nb-hero-copy">
        <p className="nb-hero-kicker">Island Operations · Live</p>
        <h2 className="nb-hero-title">Nimbus</h2>
        <p className="nb-hero-sentence">{statusSentence(state)}</p>

        <div className="nb-hero-meta">
          <span>
            Controller <b>{controllerLabel[state.controllerMode]}</b>
          </span>
          <span>
            Battery <b>{Math.round(state.batteryPct)}%</b>
          </span>
          <span>
            Net <b>{state.netPowerKw >= 0 ? "+" : ""}{state.netPowerKw} kW</b>
          </span>
          <span>
            {state.activeEventLabel ? (
              <b>{state.activeEventLabel}</b>
            ) : (
              "No active event"
            )}
          </span>
        </div>
      </div>
    </section>
  );
}
