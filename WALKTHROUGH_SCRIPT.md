# Nimbus — Full App Walkthrough Script

A screen-by-screen tour of the whole product, in the order a judge would see it.
Every **[CLICK]** is a thing you actually do on screen; the text under it is what
you say while you do it. Runs about 6–8 minutes at a normal pace. For the tighter
pitch versions, see `DEMO_SCRIPT.md`.

> Honesty line, say it once near the top: **the controller, the signal
> processing, and the evaluation are real code. The island grid is a
> deterministic simulation.**

---

## 0. Before you start

- Dev server running, dashboard open at `/`.
- Controller set to **Naive**.
- No active event. If in doubt, hit **Reset** first.
- Have `/evaluation` open in a second tab with a 100-run already completed, as a
  fallback.

---

## 1. Landing on the dashboard — the island at a glance (40s)

> This is Nimbus. It's an autonomous energy manager for an island microgrid —
> solar, wind, one big battery, and four loads that draw power.

**[CLICK] nothing — just walk the top of the screen.**

- **Header, top right.** Three things live here: a **System** status pill
  (Stable / Watch / Warning / Critical), an **Event** pill showing what's
  happening to the grid, and the **controller switch** — Naive, Reactive, Nimbus.
  Same switch is mirrored inside the page.
- **Hero band.** The little island scene — the sky tints with system severity.
  One plain-English sentence describing the island right now, then the four
  numbers that matter: active controller, battery %, net power, active event.

> Right now it's a calm day, we're on the **Naive** controller, battery's healthy,
> net power is positive — the battery is charging.

---

## 2. Island Energy Flow — the live diagram (30s)

**[CLICK] point at the flow diagram.**

> This is the grid as a flow. Solar and wind on the left feed the **Battery
> Reserve** in the middle. The battery feeds the four loads on the right:
> Hospital, Desalination, Residential, Resort.

- Line **thickness and speed = how much power is moving.** 
- The note up top says **charging + surplus** or **discharging + deficit**.
- Each load node shows its operating % and its draw in kW, and a state word —
  Normal, Reduced, Throttled, Shed.

---

## 3. Key Energy Metrics + live chart (30s)

**[CLICK] scroll to the metrics grid.**

> Six headline metrics, each with a trend arrow and a sparkline: solar, wind,
> total generation, total demand, **net energy balance**, and **battery reserve**.
> The two that turn amber and red under stress are net balance and battery.

**[CLICK] point at the Live Energy Chart below the cards.**

> This is recorded simulation history — generation, demand, battery, net power
> over time. When the storm hits, this is where you'll see the net-power line
> dive below zero.

---

## 4. Resource Control — the four loads (45s)

**[CLICK] scroll to Resource Control.**

> Here's what Nimbus is actually allowed to touch. Each card shows operating
> percent, current demand, a live explanation, and its **criticality and floor**
> — the minimum level it can ever be taken to.

- **Hospital** — carries a **"Never shed"** shield. Locked at 100%. It is not in
  the set of things any controller can reduce.
- **Desalination** — this is the island's drinking water. It can be *throttled
  smoothly* but never stopped, and never below its floor.
- **Residential** — trimmed gently, and only after the resort.
- **Resort** — trimmed first. Pool heaters, non-essential AC.

> The rule of the whole system is in one line under these cards: resort first,
> then residential, desalination only as a last resort and never off, hospital
> never.

---

## 5. Controller panel + Stability panel (40s)

**[CLICK] point at the Controller panel in the right column.**

> Three controllers, swappable live. **Naive** looks at battery percent only.
> **Reactive** adds current net power and a bit of hysteresis. **Nimbus** is the
> one that reads trajectory.

**[CLICK] point at the Stability Panel just below it.**

> This is Nimbus's early-warning input. Energy balance, then a **filtered**
> energy balance with the noise removed, then **velocity** and **acceleration**
> of that balance — how fast, and how fast the falling-apart is speeding up.
> Plus a severity and trajectory read, and a one-line interpretation.

> Naive and Reactive can't see any of this. Only Nimbus acts on it.

---

## 6. Break the grid (45s)

**[CLICK] Event Controls → Storm.** (Or **Compound Crisis** for the dramatic run.)

> Storm. Solar and wind both collapsing.

**[Stop talking for two seconds. Let them watch.]**

> Net power just went negative — we're draining the battery to hold the lights
> on. Watch the Naive controller: it does nothing until battery is already low,
> then it snaps whole loads off at once. There — it just cut **Residential**, and
> the battery *kept* falling. In a real hurricane that's a neighborhood going
> dark.

> Every event ramps up, holds, and eases back on its own — nothing stays broken
> permanently.

---

## 7. Why Nimbus Acted — the explainability panel (40s)

**[CLICK] switch controller to Nimbus. Re-trigger the same Storm (or Reset then Storm).**

> Same storm, same island, Nimbus now.

**[CLICK] point at "Why Nimbus Acted".**

> Every decision it makes shows up here: the **action** it took, the severity and
> trajectory it saw, a plain-English **reason**, what it **protected** versus what
> it **reduced**, the **expected outcome**, and the exact before→after percentages
> for each load. Down the bottom there's the machine reason-code.

> Look at what it shed — resort down first, residential trimmed gently, hospital
> untouched, water throttling smoothly. And it moved *earlier* than Naive did,
> because it was watching velocity, not waiting for the battery.

**[CLICK] "Enhance with AI".**

> This rewrites the same decision as a sentence a tired operator can read at
> 3 a.m. If the AI service isn't configured it just falls back to the
> deterministic text — labeled, no silent failure.

---

## 8. Recovery (20s)

**[Let it run past the storm's peak.]**

> Storm's easing. Nimbus brings loads back **gradually and in order** — water
> first, then residential, then the resort — so the island doesn't lurch from
> blackout straight into overload. The cards walk back up through "Restoring".

---

## 9. Persistence (15s)

**[CLICK] the "Save run to Supabase" button in the right column.**

> Optional. If Supabase env vars are set it writes the run summary; if not, you
> get a clear "persistence unavailable" message and the app just keeps running.
> Nothing depends on the network.

---

## 10. Evaluation page — prove it isn't luck (90s)

**[CLICK] "Evaluation →" in the header.**

> One storm could be a fluke. This page runs all three controllers against the
> same batch of randomized disturbances.

**[CLICK] point at "Same-Scenario Fairness".**

> This is the fairness guarantee: every controller gets the identical starting
> battery, solar and wind availability, demand, event type, severity, duration,
> recovery speed, timestep, and **random seed**. Only the control logic differs.

**[CLICK] point at the three strategy cards.**

> Quick recap of what each controller does differently.

**[CLICK] pick 100, then "Run 100 scenarios".**

> This is a compute loop — no real-time waiting. It's the exact same simulation
> and controller code as the live dashboard.

**[While it runs, narrate the progress bar.]**

**[CLICK] when results appear — walk the Controller Comparison table.**

> Mean values across 100 runs, best in each row highlighted. Critical uptime,
> water availability, total load shed, recovery time. Naive and Reactive interrupt
> critical services in some fraction of runs. **Nimbus holds critical uptime at
> 100%**, sheds less overall, and recovers faster. Where Nimbus doesn't win a
> row, the real number is shown unchanged.

**[CLICK] scroll to the charts, then the Prototype Score breakdown.**

> Same data as bars. And the score at the bottom is a weighted composite —
> weights and components shown, with an honest disclaimer that it's a
> prototype scoring heuristic, not an industry standard.

---

## 11. Self-tests (15s)

**[CLICK] "Run self-tests" at the bottom of the Evaluation page.**

> This hits a real endpoint that checks the simulation invariants — hospital
> never drops, water never fully stops, energy balance math holds. Green means
> the guarantees I've been describing are actually enforced in code.

---

## 12. Close (15s)

**[CLICK] back to the live dashboard.]**

> That's the whole product. A live grid, a controller that sees trouble coming,
> an audit trail for every action, and a hundred-storm evaluation that says it
> wasn't a lucky demo. The hospital stays lit, the water keeps running, and
> nobody had to wake up and guess.

---

## If asked…

- **"Is the AI doing the control?"** No. The controller is deterministic logic on
  the stability signals. The AI only rephrases the explanation. That's on
  purpose — you want a grid controller you can audit.
- **"Is the grid real?"** The grid is a deterministic simulation. Controller,
  signal processing, and evaluation are real. Next step is hardware-in-the-loop
  against a real battery controller.
- **"What's the early-warning trick?"** Nimbus filters the energy balance, takes
  its velocity and acceleration, and escalates one tier *before* the battery
  threshold would trigger — unless the island is clearly healthy.
