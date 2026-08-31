"use client";

import type { ControllerMode } from "@/lib/nimbus/types";
import { controllerBlurb, controllerLabel } from "./presentation";

const MODES: ControllerMode[] = ["naive", "reactive", "nimbus"];

export function ControllerSelector({
  active,
  onChange,
}: {
  active: ControllerMode;
  onChange: (mode: ControllerMode) => void;
}) {
  return (
    <section className="nb-panel nb-panel-pad">
      <h2 className="nb-panel-title">Controller</h2>

      <div className="seg" role="radiogroup" aria-label="Active controller">
        {MODES.map((mode) => (
          <button
            key={mode}
            type="button"
            role="radio"
            aria-checked={active === mode}
            className="seg-btn"
            data-active={active === mode}
            onClick={() => onChange(mode)}
          >
            {controllerLabel[mode]}
          </button>
        ))}
      </div>

      <p className="seg-blurb">
        <span className="seg-blurb-tag">Active</span>
        {controllerBlurb[active]}
      </p>
    </section>
  );
}
