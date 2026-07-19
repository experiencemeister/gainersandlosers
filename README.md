# Household Manager — the Skylight Watcher

A household operating layer for Thomas + Lauren that removes the mental load of
family logistics. **North star: zero forgotten Skylight calendar items.**

Phase 0 + the Phase 1 coverage engine — four cron jobs on the existing Mac mini
/ Donna stack that text both spouses via iMessage. No new app, no dashboard, no
agent for Lauren to talk to. Her one requirement: *"look at the Skylight
calendar and don't forget things."* That's this.

## What it does

Four jobs, each capped at 5 lines so it's scannable on a lock screen:

- **Cron A — Morning brief (6:00 AM).** Today's Skylight events + each spouse's
  Google Calendar summary + who's on point for drop-off/pickup + tonight's
  dinner if planned.
- **Cron B — Evening look-ahead (8:30 PM).** Tomorrow + the next 72 hours from
  Skylight; anything added that day is called out explicitly as `NEW:`.
- **Cron C — Forget-proofing (7:00 AM).** Any event with prep implications —
  birthday party → gift, spirit day → outfit, permission form → sign & return —
  gets a T-3 and T-1 nudge (forms also get T-7). Keyword heuristic today,
  pluggable for Claude classification later.
- **Cron D — Weekly coverage scan (Sun 5:00 PM, Phase 1).** Cross-references
  Lauren's residency call schedule (ICS export, or Claude-parsed JSON from a
  forwarded PDF) × Thomas's travel/commitments × kid events over the next 21
  days. Any day with **no adult on point** is flagged weeks ahead — and a
  babysitter/grandparent text is auto-drafted for approval and forwarding.

Both adults get the **same** briefs — equal visibility is a hard constraint.
The call schedule also feeds the morning brief's "who's on point" line.

## Example output

```
☀️ Sat Jul 19
📅 8:30a Summer camp (2) • 5:30p Soccer (Ava)
Thomas: 9a Investor call, 2p Warehouse walkthrough
Lauren: On call — nights
🚗 On point: Thomas • 🍽️ Dinner: sheet-pan tacos
```

```
🔔 Prep heads-up
T-1 Field trip permission form (TOMORROW) → sign & return the form
T-3 Mia's birthday party (in 3d) → buy a gift
T-3 Spirit day: crazy hair (in 3d) → lay out an outfit
```

```
🗓️ Coverage check — next 21 days
⚠️ Mon Jul 27: no adult (Thomas: Travel — Nashville; Lauren: Call — MICU) — 1 kid event(s)
Sitter draft(s) follow — forward if they look right.
```

## Run it

```bash
npm install
npm run demo              # all three jobs against a fixture household — see exactly what gets texted
npm test                  # vitest: pure-logic + integration suite
npm run typecheck         # tsc
npm run brief:morning     # run one job (dry-runs to stdout unless HM_IMESSAGE_CMD is set)
```

Every entrypoint defaults to **fixtures + dry-run delivery**, so it's safe to run
anywhere. Wiring the real Skylight/Google data and iMessage delivery on the Mac
mini is two switches — see [`docs/OPERATIONS.md`](docs/OPERATIONS.md).

## How it's built

Fragile integrations are quarantined behind adapters; the logic that decides
*what to say* is pure and tested.

```
src/
  core/          pure logic — classify, coverage, point-person, compose, diff, format, time
  adapters/      Skylight + Google + call schedule (defensive parsers) + iMessage delivery
  store/         snapshot file for NEW-detection across runs
  jobs/          the four cron entrypoints (runMorningBrief, …, runCoverageScan)
  fixtures.ts    deterministic sample household for demo + tests
  runtime.ts     wires deps from env; fixtures + dry-run by default
```

The Skylight API is reverse-engineered and *will* drift, so its normalizer
treats every field as optional and returns `null` (never throws) on bad data,
and the client degrades to an empty list on failure — a thin brief beats a
skipped one.

## Roadmap

- **Phase 1 (remaining)** — school-flyer photo/PDF intake: photo texted or
  emailed in → dates extracted by Claude → written to Skylight + confirmation
  text. Needs the live image pipeline on the Mac mini; the schedule ingest and
  coverage engine above are done.
- **Phase 2** — Sunday meal planning → Instacart shoppable list (official MCP);
  staples replenishment prediction.
- **Phase 3+** — standalone app, chore/reward automation, RSVP tracking,
  date-night finder, maintenance cadences.

Until then it stays exactly this: a watcher that texts. Nothing else.
