# Operations — Household Manager Phase 0

This is the runbook for the Skylight Watcher on the Mac mini.

## What Phase 0 is

Three cron jobs that text Thomas and Lauren so nothing on the Skylight calendar
is a surprise. No app, no dashboard, no agent for Lauren to talk to — iMessage
is the whole UI.

| Cron | When | What |
|------|------|------|
| A — morning brief | 6:00 AM daily | Today's Skylight events, each spouse's calendar, who's on point, tonight's dinner |
| B — evening look-ahead | 8:30 PM daily | Tomorrow + next 72h; anything newly added — however far out — flagged `NEW:` |
| C — forget-proofing | 7:00 AM daily | Prep nudges (gift / outfit / form / food / supply) at T-7 (forms), T-3, T-1 |
| D — coverage scan (Phase 1) | Sun 5:00 PM | Lauren's call shifts × Thomas's commitments × kid events, 21 days out; conflicts + sitter drafts |

Every message is capped at 5 lines so it's scannable on a lock screen.

## Running it

```bash
npm install
npm run demo              # all three jobs against the fixture household (safe anywhere)
npm run brief:morning     # one job, dry-run to stdout unless HM_IMESSAGE_CMD is set
npm test                  # the pure-logic + integration suite
```

By default every entrypoint runs against **fixtures** and **dry-runs** delivery
to stdout, so it's safe to run on any machine. Two switches make it live:
real event data (a live `EventProvider`) and real delivery (`HM_IMESSAGE_CMD`).

## Going live on the Mac mini

1. Copy `.env.example` → `.env` and fill in Skylight creds, phones, kid names.
2. Set `HM_IMESSAGE_CMD` to the Photon/Spectrum bridge command (`{phone}` is
   substituted, body piped to stdin). Without it, jobs print instead of texting.
3. Wire a **live event provider**. The jobs read events through the
   `EventProvider` seam (`src/adapters/provider.ts`). `LiveEventProvider` needs
   a `ToolCaller` — a function that invokes an MCP tool by name and returns its
   JSON result. Two supported ways to supply one:

   - **Under the Donna agent** (recommended): the agent already has
     `@eaglebyte/skylight-mcp` and the Google Calendar MCP connected. Invoke the
     job functions (`runMorningBrief(deps)`, etc.) with a `provider` built from
     `new LiveEventProvider(agentToolCaller, config, calendarMap)`, passing the
     agent's tool-call function as `agentToolCaller`.
   - **Standalone cron** (no agent): spin up the MCP server as a child process
     and speak MCP stdio to it. Implement `ToolCaller` with
     `@modelcontextprotocol/sdk`'s `Client` + `StdioClientTransport`, point it at
     `npx @eaglebyte/skylight-mcp`, and pass Skylight creds via env. This is the
     path to build out when Donna isn't in the loop.

   Then override the default provider:

   ```ts
   import { defaultDeps } from "./runtime.ts";
   import { LiveEventProvider } from "./adapters/provider.ts";

   const provider = new LiveEventProvider(toolCaller, config, {
     thomas: "thomas@gmail.com",
     lauren: "lauren@gmail.com",
   });
   await runMorningBrief(defaultDeps({ provider }));
   ```

4. `crontab ops/crontab.example` (edit `REPO` first).

## Lauren's call schedule (Phase 1)

The coverage engine reads `HM_CALL_SCHEDULE_PATH` (default
`./data/lauren-schedule.ics`). Two supported formats, chosen by extension:

- **`.ics`** — an Amion/QGenda calendar export or subscription feed saved to
  that path. The built-in parser handles date-only and timed VEVENTs, line
  folding, and escaped text. Times without an offset are treated as
  hospital-local = household-local (both Columbus).
- **`.json`** — the forwarded-PDF fallback: when a monthly schedule email/PDF
  arrives, have Claude parse it into
  `[{"date":"2026-07-30","label":"Call"}, {"start":"2026-08-02T17:00:00","end":"2026-08-03T08:00:00","label":"Nights"}]`
  and save it to the same path (point `HM_CALL_SCHEDULE_PATH` at the `.json`).

A missing file is fine — coverage runs on calendars alone. Conservatism is
intentional: every day a shift *touches* counts as Lauren-out (post-call
included). A false positive costs a glance at a text; a false negative costs a
9 PM sitter scramble.

The schedule also feeds Cron A: a shift covering today is injected into the
point-person heuristic, so the morning brief hands drop-off to Thomas (or
flags a gap) without Lauren maintaining her Google Calendar.

Sitter drafts are sent to the approver (`HM_DEFAULT_POINT_PERSON`) only —
the watcher **never texts a sitter directly**; a human forwards the draft.

## Defensiveness (why the Skylight API won't page you at 6 AM)

Skylight's API is reverse-engineered and will drift. Guards:

- `normalizeSkylightEvent` treats every field as optional, probes the several
  shapes seen in the wild, and returns `null` (not a throw) on unusable items.
- `SkylightClient.getEvents` catches and logs, returning `[]` on failure. A
  thin brief is better than a skipped one.
- Tool names live in one place (`src/adapters/skylight.ts`); if the package
  renames a tool, that's the only edit.

## Open questions from the build brief — current answers

- **Does the Skylight MCP expose the meal-plan (PLUS) feature?** Not relied on
  in Phase 0. Dinner is detected from any calendar item matching
  dinner/meal/supper (`findDinner` in `compose.ts`). If the MCP later exposes a
  real meal-plan source, add it as another `EventProvider` fetch and drop the
  keyword heuristic.
- **Best source for Lauren's call schedule?** Answered by supporting both: an
  ICS export/feed if her program offers one (preferred — zero effort monthly),
  else the forwarded-PDF → Claude-parsed JSON fallback. See "Lauren's call
  schedule" above. An all-day "on call / nights" block on her Google Calendar
  still works too (shared unavailability keywords).
- **One shared identity or per-person texts?** Shared identity, personalized
  content — both adults get the same brief (equal visibility, a hard
  constraint). `broadcast()` sends the one composed brief to every adult.
- **Naming / email identity?** Follows the existing named-agent convention;
  slot the watcher in as its own identity when wiring the Donna stack.
