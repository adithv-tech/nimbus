"use client";

import type { EventId, IslandState } from "@/lib/nimbus/types";
import { eventLabel } from "./presentation";

type Kind = Exclude<EventId, null>;

const EVENTS: Array<{ id: Kind; hint: string; tone: string }> = [
  { id: "storm", hint: "Major solar + wind loss", tone: "storm" },
  { id: "cloud_cover", hint: "Moderate solar loss", tone: "cloud" },
  { id: "wind_drop", hint: "Rapid wind loss", tone: "wind" },
  { id: "tourist_surge", hint: "Resort + residential demand up", tone: "surge" },
  { id: "water_emergency", hint: "Desalination demand up", tone: "water" },
  { id: "compound_crisis", hint: "Generation loss + demand spike", tone: "crisis" },
];

export function EventControls({
  state,
  onEvent,
  onReset,
}: {
  state: IslandState;
  onEvent: (id: Kind) => void;
  onReset: () => void;
}) {
  return (
    <section className="nb-panel nb-panel-pad">
      <h2 className="nb-panel-title">Event Controls</h2>

      <div className="evt-grid">
        {EVENTS.map((e) => {
          const active = state.activeEvent === e.id;
          return (
            <button
              key={e.id}
              type="button"
              className="evt-btn"
              data-tone={e.tone}
              data-active={active}
              onClick={() => onEvent(e.id)}
            >
              <span className="evt-name">{eventLabel[e.id]}</span>
              <span className="evt-hint">{e.hint}</span>
              {active && <span className="evt-live">Live</span>}
            </button>
          );
        })}
      </div>

      <button type="button" className="btn btn-reset" onClick={onReset}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
          <path
            d="M4 12a8 8 0 1 1 2.5 5.8M4 12V6m0 6h6"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        Reset Simulation
      </button>

      <p className="btn-hint">
        Every event ramps, holds, then eases back on its own — nothing is left
        permanently broken. Triggering a new event replaces the current one.
        Reset returns the island to healthy defaults and clears chart history.
      </p>
    </section>
  );
}
