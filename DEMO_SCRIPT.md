# Nimbus — Demo & Pitch Scripts

Scripts for judging. Three lengths so you can fit any slot. Each one is written to
be *spoken*, not read off a slide. The emotion is carried by real stakes — a
hospital, clean water, a storm — not by adjectives. Say less, mean it.

> One honesty note to keep in every version: Nimbus is a **working prototype on a
> deterministic island simulation**. The control logic, signal processing, and
> evaluation are real code. The grid is simulated. Judges trust you more when you
> say this out loud.

---

## 1. The 60-second hook (no screen, or one slide)

> Picture a small island. Fifteen thousand people. One hospital, one desalination
> plant that makes their drinking water, a few thousand homes, and a resort that
> pays for most of it. All of it runs on solar, wind, and one big battery.
>
> Now a storm rolls in. Solar drops by seventy percent. Wind whips around and
> then dies. Demand spikes because everyone's home with the lights on.
>
> Today, a human operator watches a wall of gauges and starts pulling breakers.
> If they're slow, the battery hits zero and the whole island goes dark —
> including the ICU and the pumps that make water.
>
> **Nimbus is the operator that never blinks.** It watches the *rate* the grid is
> falling apart, acts thirty seconds before a human would, and it sheds the
> resort pool heaters and dims streetlights so it never has to touch the hospital
> or the water.
>
> We built the controller, the early-warning signal processing, and an
> evaluation that runs it against a hundred randomized storms. Against a naive
> battery-threshold controller, Nimbus keeps critical services at a hundred
> percent uptime where the others brown out.
>
> The hospital stays lit. The water keeps running. That's the whole point.

---

## 2. The 3-minute live demo (driving the dashboard)

**Setup before you start talking:** dashboard open, controller set to **Naive**,
no event active.

### Beat 1 — the island (20s)
> This is a live simulation of an island microgrid. Top left, generation — solar
> and wind. Middle, the four things that draw power: the hospital, the
> desalination plant, residential, and the resort. Bottom, the battery. Right
> now it's a calm day and we're running a **naive controller** — it only looks at
> battery percentage, which is how a lot of small grids actually work.

### Beat 2 — break it (30s)
> Let's bring in a storm.

*(Click **Storm**, or **Compound Crisis** for the dramatic version.)*

> Generation is collapsing. Watch the net-power line go negative — we're now
> draining the battery to keep the lights on. The naive controller does nothing
> until battery is already low, then it slams loads off all at once. Look — it
> just cut **residential** and the battery still kept falling. If this were real,
> that's a neighborhood in the dark during a hurricane.

*(Let it run until something critical browns out or the battery bottoms.)*

### Beat 3 — the switch (45s)
> Same storm. Same island. Now switch the controller to **Nimbus**.

*(Click **Nimbus**. Trigger the same event again / reset and re-run.)*

> Two things are different. First, the **Stability panel** on the right —
> velocity and acceleration of the energy balance. Nimbus isn't waiting for the
> battery to be low; it can see how *fast* we're heading for trouble and it acts
> now, while it's cheap.
>
> Second, look at *what* it shed. The resort dropped to forty-five percent. Pool
> heaters, non-essential AC. Residential got trimmed gently, not cut. And the
> hospital —

*(Point at the Hospital card with the "Protected" shield.)*

> — the hospital never moves. It's not even in the list of things Nimbus is
> allowed to touch. The desalination plant is on a separate control loop that
> throttles it smoothly but never below the level that keeps water flowing.

### Beat 4 — why it acted (25s)
> Every action has a reason. This panel — **"Why Nimbus Acted"** — is generated
> from the controller's actual decision: what it saw, what it did, what it
> expects to happen next. An operator at 3 a.m. can read this and trust it, or
> override it. It's not a black box.

### Beat 5 — prove it isn't luck (35s)
> One storm could be a fluke. Go to the **Evaluation** page.

*(Open `/evaluation`, run 100 scenarios.)*

> This runs all three controllers against a hundred randomized disturbances —
> different storms, tourist surges, water emergencies — the exact same code path
> as the live dashboard. Naive and reactive both interrupt critical services in
> some fraction of runs. Nimbus holds critical uptime at a hundred percent, uses
> less load-shedding overall, and recovers faster once the storm passes.
>
> That's the pitch: it's not just calmer in the demo, it's calmer across a
> hundred storms we didn't hand-pick.

### Close (10s)
> The hospital stays lit. The water keeps running. Nobody had to wake up and
> guess. Thank you — happy to dig into any part of it.

---

## 3. The 90-second version (screen, but tight)

> This is an island microgrid — solar, wind, one battery, and four loads: a
> hospital, the plant that makes the island's drinking water, homes, and a
> resort. I'm going to break it and show you two ways it can go.
>
> *(Trigger Storm on Naive.)* Naive controller — battery-threshold only. It
> waits until the battery is nearly flat, then cuts whole neighborhoods at once,
> and it *still* nearly blacks out. That's the status quo on a lot of small
> grids.
>
> *(Switch to Nimbus, re-run.)* Same storm, Nimbus. It's watching how fast the
> grid is deteriorating, not just where the battery is, so it acts early — and it
> spends that early action on the resort's pool heaters and a gentle trim to
> residential. The hospital is a protected load; Nimbus physically cannot shed
> it. Water production throttles smoothly but never stops.
>
> *(Point at "Why Nimbus Acted.")* And every decision comes with a plain-English
> reason an operator can audit.
>
> *(Evaluation page.)* Across a hundred randomized storms: naive and reactive
> brown out critical services in some runs; Nimbus keeps them at a hundred
> percent and recovers faster. The hospital stays lit, the water keeps running,
> and nobody had to guess. That's Nimbus.

---

## Emotional anchors (drop one in, don't stack them)

Use at most one of these per talk. They work because they're specific and true
to what's on screen — a shed "residential" block *is* somebody's house.

- **Neonatal ICU / dialysis:** "The loads Nimbus protects aren't abstract. A
  dialysis session can't pause for a brownout. A ventilator can't."
- **Water:** "On an island, the desalination plant *is* the tap. If it stops,
  there's no reservoir to fall back on — you're trucking in bottled water within
  a day."
- **The 3 a.m. operator:** "Somewhere there's a person whose job is to stare at
  this during every storm and decide who loses power. Nimbus doesn't replace
  their judgment — it gives them a system that already made the safe move and
  told them why."
- **After the storm:** "Recovery matters as much as the crisis. Nimbus brings
  loads back gradually and in order, so the island doesn't lurch from blackout to
  overload. The kids' school has power again before the resort's tennis-court
  lights."

---

## Delivery notes

- **Let the screen breathe.** After you trigger the storm, stop talking for two
  seconds and let them watch the line go negative.
- **Name the villain once:** the status quo is a tired human pulling breakers by
  hand, too late.
- **Don't oversell the AI.** The strongest line is "it acts thirty seconds
  earlier and it never touches the hospital." That's concrete and checkable.
- **Have the evaluation already run** in a second tab in case the live run is
  slow.
- **If asked "is this real?":** "The controller, the signal processing, and the
  evaluation are real code. The island is a simulation. Next step is a hardware-
  in-the-loop test against a real battery controller."
