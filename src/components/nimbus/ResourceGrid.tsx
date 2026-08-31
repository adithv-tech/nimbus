import type { ReactNode } from "react";
import type { IslandResource, IslandState, ResourceId } from "@/lib/nimbus/types";
import { Badge } from "@/components/ui/Badge";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { kw, pct } from "@/lib/utils";
import { RESOURCE_PRIORITY, resourceExplanation } from "@/lib/nimbus/derive";
import { criticalityText, resourceStateText } from "./presentation";

const STATE_SEV_CLASS: Record<IslandResource["state"], string> = {
  protected: "sev-stable",
  normal: "sev-stable",
  restoring: "sev-stable",
  cooldown: "sev-watch",
  throttled: "sev-warning",
  reduced: "sev-warning",
  shed: "sev-critical",
};

const ICONS: Record<ResourceId, ReactNode> = {
  hospital: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3l7 3v6c0 5-3.5 8-7 9-3.5-1-7-4-7-9V6l7-3Z" />
      <path d="M12 9v6M9 12h6" />
    </svg>
  ),
  desalination: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11Z" />
    </svg>
  ),
  residential: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 11 12 4l9 7M5 10v10h14V10" />
      <path d="M10 20v-6h4v6" />
    </svg>
  ),
  resort: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 21V9M12 9c-4-3-8 0-8 0s2-6 8-4c6-2 8 4 8 4s-4-3-8 0Z" />
      <path d="M6 21h12" />
    </svg>
  ),
};

function ResourceCard({ r, state }: { r: IslandResource; state: IslandState }) {
  return (
    <article className="resource" data-state={r.state}>
      <div className="resource-head">
        <span className="resource-icon">{ICONS[r.id]}</span>
        <div className="resource-headings">
          <h3 className="resource-name">{r.label}</h3>
          <p className="resource-priority">{RESOURCE_PRIORITY[r.id]}</p>
          {r.id === "hospital" && (
            <span className="hospital-shield">
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none">
                <path d="M12 3l7 3v6c0 5-3.5 8-7 9-3.5-1-7-4-7-9V6l7-3Z" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" />
              </svg>
              Never shed
            </span>
          )}
        </div>
        <Badge className={STATE_SEV_CLASS[r.state]}>
          {resourceStateText[r.state]}
        </Badge>
      </div>

      <div className="resource-figures">
        <div>
          <span className="resource-pct">{pct(r.operatingPct)}</span>
          <em>Operating</em>
        </div>
        <div>
          <span className="resource-kw">{kw(r.currentDemandKw)}</span>
          <em>Demand</em>
        </div>
      </div>

      <ProgressBar value={r.operatingPct} />

      <p className="resource-explain">{resourceExplanation(r, state)}</p>
      <p className="resource-crit">
        Criticality · {criticalityText[r.criticality]} · floor{" "}
        {pct(r.minimumOperatingPct)}
      </p>
    </article>
  );
}

export function ResourceGrid({ state }: { state: IslandState }) {
  return (
    <section className="nb-panel nb-panel-pad">
      <h2 className="nb-panel-title">Resource Control</h2>
      <div className="nb-resources">
        {state.resources.map((r) => (
          <ResourceCard key={r.id} r={r} state={state} />
        ))}
      </div>
      <p className="btn-hint" style={{ textAlign: "left" }}>
        Hospital is locked at 100% and never shed. Resort is trimmed first, then
        residential; desalination is throttled only as a last resort and never
        stopped. Services restore gradually once generation recovers.
      </p>
    </section>
  );
}
