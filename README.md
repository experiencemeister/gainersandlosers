# Household Manager — Phase 0: the Skylight Watcher

A household operating layer for Thomas + Lauren that removes the mental load of
family logistics. **North star: zero forgotten Skylight calendar items.**

Phase 0 is deliberately small — three cron jobs on the existing Mac mini / Donna
stack that text both spouses via iMessage. No new app, no dashboard, no agent
for Lauren to talk to. Her one requirement: *"look at the Skylight calendar and
don't forget things."* That's this.

## What it does

Three jobs, each capped at 5 lines so it's scannable on a lock screen:

- **Cron A — Morning brief (6:00 AM).** Today's Skylight events + each spouse's
  Google Calendar summary + who's on point for drop-off/pickup + tonight's
  dinner if planned.
- **Cron B — Evening look-ahead (8:30 PM).** Tomorrow + the next 72 hours from
  Skylight; anything added that day is called out explicitly as `NEW:`.
- **Cron C — Forget-proofing (7:00 AM).** Any event with prep implications —
  birthday party → gift, spirit day → outfit, permission form → sign & return —
  gets a T-3 and T-1 nudge (forms also get T-7). Keyword heuristic today,
  pluggable for Claude classification later.

Both adults get the **same** brief — equal visibility is a hard constraint.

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
  core/          pure logic — classify, point-person, compose, diff, format, time
  adapters/      Skylight + Google (defensive normalizers) + iMessage delivery
  store/         snapshot file for NEW-detection across runs
  jobs/          the three cron entrypoints (runMorningBrief, …)
  fixtures.ts    deterministic sample household for demo + tests
  runtime.ts     wires deps from env; fixtures + dry-run by default
```

The Skylight API is reverse-engineered and *will* drift, so its normalizer
treats every field as optional and returns `null` (never throws) on bad data,
and the client degrades to an empty list on failure — a thin brief beats a
skipped one.

## Roadmap (not in this phase)

- **Phase 1** — ingest Lauren's residency call schedule (Amion/QGenda/ICS);
  coverage-conflict engine that flags days with no adult on point 2–3 weeks out;
  school-flyer photo/PDF intake → Skylight.
- **Phase 2** — Sunday meal planning → Instacart shoppable list (official MCP);
  staples replenishment prediction.
- **Phase 3+** — standalone app, chore/reward automation, RSVP tracking,
  date-night finder, maintenance cadences.

Phase 0 stays exactly this: a watcher that texts. Nothing else.
