# Nimbus

**An autonomous energy manager for an island microgrid.**

Picture a small island: one hospital, one desalination plant that makes the
island's drinking water, a few thousand homes, and a resort. All of it runs on
solar, wind, and one big battery. A storm rolls in — solar drops, wind whips
around and dies, demand spikes. Today a human operator watches a wall of gauges
and starts pulling breakers. If they're slow, the battery hits zero and the
island goes dark — including the ICU and the water pumps.

Nimbus is the operator that never blinks. It watches the *rate* the grid is
falling apart, acts ~30 seconds before a human would, and spends that early
action on the resort's pool heaters and a gentle trim to homes — so it never has
to touch the hospital or the water.

> **Honesty note.** The controller, the early-warning signal processing, and the
> evaluation harness are real code. The island grid itself is a **deterministic
> simulation** — sized to be legible and dramatic within seconds of wall-clock
> time, not derived from a real grid model.

---

## What's in the box

| Piece | Where | What it does |
|---|---|---|
| **Live dashboard** | `/` | Real-time island simulation. Swap between three controllers, trigger disturbances, watch loads get shed and restored, read *why* every decision was made. |
| **Evaluation** | `/evaluation` | Runs all three controllers against 10–100 randomized storms on the *same* seeded scenarios and reports critical uptime, water availability, load shed, and recovery time. |
| **Three controllers** | `src/lib/nimbus/controllers.ts` | `naive` (battery % only), `reactive` (battery % + net power + hysteresis), `nimbus` (filtered velocity/acceleration early warning + PD desalination loop + full shed → cooldown → restoring state machine). |
| **Explainability** | "Why Nimbus Acted" panel + `/api/explain` | Every decision carries a plain-English reason, what it protected vs. reduced, and before→after percentages. Optionally polished by an LLM. |
| **Self-tests** | `/api/selftest` | Checks the simulation invariants: hospital never drops, water never fully stops, energy-balance math holds. |

### The four loads

| Load | Criticality | Floor | Can be… |
|---|---|---|---|
| **Hospital** | vital | 100% | never touched — not in any controller's reach |
| **Desalination plant** | essential | 45% | throttled smoothly (PD loop), never stopped |
| **Residential grid** | flexible | 40% | trimmed gently, and only after the resort |
| **Resort district** | discretionary | 0% | trimmed and shed first |

The rule of the whole system: **resort first, then residential, desalination only
as a last resort and never off, hospital never.**

---

## Requirements

- **Node.js 20+** (developed on Node 24)
- npm (or yarn / pnpm / bun)

That's it. Nimbus runs fully offline with no external services.

---

## Install

```bash
git clone <this-repo> nimbus2.0
cd nimbus2.0
npm install
```

---

## Run

### Development

```bash
npm run dev
```

Open <http://localhost:3000> — that's the live dashboard. The evaluation page is
at <http://localhost:3000/evaluation>.

### Production build

```bash
npm run build
npm run start
```

### Lint

```bash
npm run lint
```

---

## Using the dashboard

1. **Land on `/`.** Calm day, `Naive` controller selected, battery healthy, net
   power positive (battery charging).
2. **Pick a controller** in the header or the right-hand panel: `Naive`,
   `Reactive`, or `Nimbus`.
3. **Break the grid.** Use *Event Controls* to trigger a disturbance:
   `Storm`, `Cloud Cover`, `Wind Drop`, `Tourist Surge`, `Water Emergency`, or
   `Compound Crisis`. Every event ramps up, holds, and eases back on its own —
   nothing stays broken permanently.
4. **Watch the panels:**
   - **Island Energy Flow** — generation → battery → the four loads, line
     thickness = power moving.
   - **Key Energy Metrics** — solar, wind, generation, demand, net balance,
     battery reserve, each with a sparkline.
   - **Stability Panel** — the filtered energy balance plus its **velocity** and
     **acceleration**. This is Nimbus's early-warning input; the other two
     controllers can't see it.
   - **Why Nimbus Acted** — the current decision in full: action, severity,
     trajectory, reason, protected vs. reduced, expected outcome, and exact
     per-load before→after percentages.
5. **Let the storm pass.** Nimbus brings loads back gradually and in order —
   water, then residential, then the resort — so the island doesn't lurch from
   blackout into overload.
6. **Reset** any time to return to the calm baseline.

### Using the evaluation page

1. Go to `/evaluation`.
2. Read **Same-Scenario Fairness** — every controller gets the identical starting
   battery, generation availability, demand, event type, severity, duration,
   recovery speed, timestep, and **random seed**. Only the control logic differs.
3. Pick a scenario count (10 / 25 / 50 / 100) and click **Run**. This is a
   compute loop — no real-time waiting — using the exact same simulation and
   controller code as the live dashboard.
4. Read the **Controller Comparison** table (mean values, best in each row
   highlighted), the bar charts, and the **Prototype Score** breakdown (a
   weighted composite — weights shown, with an explicit "prototype heuristic, not
   an industry standard" disclaimer).
5. Click **Run self-tests** at the bottom to hit `/api/selftest` and confirm the
   simulation invariants hold.

---

## Optional integrations

Nimbus runs with **none** of these. Copy `.env.local.example` to `.env.local` to
enable them.

### Groq (LLM explanation polish)

```bash
GROQ_API_KEY=your_key
GROQ_MODEL=openai/gpt-oss-20b
```

Server-only, never exposed to the browser. When set, the **"Enhance with AI"**
button on the *Why Nimbus Acted* panel rewrites the deterministic explanation as
a sentence a tired operator can read at 3 a.m. If the key is missing or the
request fails/times out, `/api/explain` returns the deterministic fallback text,
clearly labeled. **The LLM is never in the control loop** — it only rephrases
text that already exists.

### Supabase (run persistence)

```bash
SUPABASE_URL=your_project_url
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
```

Server-only. When set, the **"Save run to Supabase"** button writes a run summary
via `/api/runs`. When not set, the route returns
`{ persisted: false, reason: "persistence unavailable" }` with HTTP 200 and the
app keeps working. Apply the schema first:

```bash
psql "$SUPABASE_DB_URL" -f supabase/schema.sql
# or paste supabase/schema.sql into the Supabase SQL editor
```

Check what's configured at any time:

```bash
curl http://localhost:3000/api/health
```

---

## Project layout

```
src/
  app/
    page.tsx              live dashboard (renders <Dashboard/>)
    evaluation/page.tsx   100-storm evaluation harness
    api/
      health/             GET  — is the app up, what's configured
      explain/            POST — optional Groq rephrasing, deterministic fallback
      runs/               POST — optional Supabase persistence
      selftest/           GET  — run simulation-invariant self-tests
  components/
    nimbus/               dashboard UI (flow diagram, panels, 3D island, controls)
    evaluation/           evaluation table + charts
    ui/                   shared primitives (Badge, ProgressBar)
  hooks/
    useNimbus.ts          drives the live simulation loop
    useAnimatedNumber.ts  number tweening for the UI
  lib/nimbus/
    simulation.ts         the tick engine (battery integration, event application)
    controllers.ts        naive / reactive / nimbus
    signals.ts            EMA filter, velocity, acceleration, severity, trajectory
    pd.ts                 PD desalination throttle loop
    events.ts             the six disturbance profiles
    evaluation.ts         seeded multi-scenario batch runner
    scenario.ts / rng.ts  reproducible scenario generation
    metrics.ts            comparison metrics + prototype score
    explainability.ts     reason codes + deterministic explanation templates
    selftest.ts           invariant checks
    config.ts             every tunable knob (documented as demo knobs, not physics)
    types.ts              shared domain types
supabase/schema.sql       optional persistence schema
docs/designs/             design docs (see note below)
DEMO_SCRIPT.md            60s / 90s / 3-min pitch scripts
WALKTHROUGH_SCRIPT.md     screen-by-screen tour (~6–8 min)
```

> **Note on `docs/designs/`.** `nimbus-v2-live-data.md` describes a planned
> extension (real Open-Meteo weather for Taʻu, American Samoa; a Groq operator
> briefing; a head-to-head view). That work is **not yet built** — the current
> app is the seeded deterministic simulation described above.

---

## How Nimbus decides (the short version)

1. The simulation computes generation − demand every tick and hands the **same**
   stability signals to all three controllers.
2. Nimbus runs the raw balance through an EMA filter, then takes its **velocity**
   (kW/s) and **acceleration** (kW/s²).
3. When the trajectory is `deteriorating` or `critical`, Nimbus escalates one
   tier on the shed ladder **early** — before the battery threshold alone would
   trigger — unless the island is clearly healthy.
4. Shedding follows the priority order (resort → residential; desalination via
   its own PD loop; hospital never). Each shed load enters `cooldown`, then
   `restoring`, and only walks back up after sustained healthy conditions.
5. Every decision is emitted as a `Decision` with a reason code and
   plain-English text. `/api/explain` can optionally rephrase it; the decision
   itself is already complete.

---

## Tech stack

- **Next.js 16** (App Router, Turbopack) · **React 19**
- **Tailwind CSS 4**
- **three.js** for the 3D island model
- **TypeScript 5**
- No database, no backend service required — the simulation runs in the browser;
  API routes are thin and all optional-service-aware.
