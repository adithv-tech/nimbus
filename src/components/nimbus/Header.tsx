"use client";

import Link from "next/link";
import type { ControllerMode, IslandState } from "@/lib/nimbus/types";
import { cn } from "@/lib/utils";
import { STATUS_WORD } from "@/lib/nimbus/derive";
import { controllerLabel, severityClass } from "./presentation";

const MODES: ControllerMode[] = ["naive", "reactive", "nimbus"];

export function Header({
  state,
  onController,
  onReset,
}: {
  state: IslandState;
  onController: (mode: ControllerMode) => void;
  onReset: () => void;
}) {
  return (
    <header className="nb-header">
      <div className="nb-brand">
        <div className="nb-logo" aria-hidden>
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
            <path
              d="M5.5 16.5a3.5 3.5 0 0 1 .6-6.96A5 5 0 0 1 16 8.2a3.3 3.3 0 0 1-.4 8.3Z"
              fill="rgba(255,255,255,0.9)"
            />
            <path
              d="M12 6.5v6m0 0-2.2-2.2M12 12.5l2.2-2.2"
              stroke="#157A52"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
        <div>
          <h1 className="nb-title">Nimbus</h1>
          <p className="nb-subtitle">Autonomous Island Energy Management</p>
        </div>
      </div>

      <div className="nb-header-controls">
        <span
          className={cn("nb-pill nb-status-pill", severityClass[state.severity])}
          data-live={state.severity !== "stable"}
        >
          <i className="nb-dot" />
          <span className="nb-pill-label">System</span>
          <b>{STATUS_WORD[state.severity]}</b>
        </span>

        <span className="nb-pill">
          <span className="nb-pill-label">Event</span>
          <b>{state.activeEventLabel ?? "No Active Event"}</b>
        </span>

        <div className="nb-seg" role="radiogroup" aria-label="Active controller">
          {MODES.map((mode) => (
            <button
              key={mode}
              type="button"
              role="radio"
              aria-checked={state.controllerMode === mode}
              className="nb-seg-btn"
              data-active={state.controllerMode === mode}
              onClick={() => onController(mode)}
            >
              {controllerLabel[mode]}
            </button>
          ))}
        </div>

        <button type="button" className="btn-ghost" onClick={onReset}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden>
            <path
              d="M4 12a8 8 0 1 1 2.5 5.8M4 12V6m0 6h6"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          Reset
        </button>

        <Link href="/evaluation" className="nb-nav-link">
          Evaluation →
        </Link>
      </div>
    </header>
  );
}
