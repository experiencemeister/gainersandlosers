import type { EventProvider } from "./adapters/provider.ts";
import type { HouseholdEvent } from "./types.ts";
import { dayKey } from "./core/time.ts";

/**
 * Deterministic sample household used by `npm run demo` and the integration
 * test. Everything is generated relative to a `now`, so the same fixture
 * exercises "today", "tomorrow", and the T-3/T-1 nudge windows no matter when
 * it runs. EDT (-04:00) is hard-coded because the demo household is in Ohio in
 * July; the real provider gets proper zoned timestamps from the APIs.
 */

const TZ = "America/New_York";
const OFFSET = "-04:00";

function addKey(baseKey: string, days: number): string {
  const d = new Date(Date.parse(baseKey + "T12:00:00Z") + days * 86_400_000);
  return d.toISOString().slice(0, 10);
}

function at(baseKey: string, dayOffset: number, hh: number, mm = 0): string {
  const k = addKey(baseKey, dayOffset);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${k}T${pad(hh)}:${pad(mm)}:00${OFFSET}`;
}

function allDay(baseKey: string, dayOffset: number): string {
  return `${addKey(baseKey, dayOffset)}T00:00:00${OFFSET}`;
}

export function buildFixtureEvents(now: Date): { skylight: HouseholdEvent[]; google: HouseholdEvent[] } {
  const base = dayKey(now, TZ);

  const skylight: HouseholdEvent[] = [
    // Today
    { id: "sky:camp", source: "skylight", title: "Summer camp drop-off", start: at(base, 0, 8, 30), allDay: false, attendees: ["kid1", "kid2"] },
    { id: "sky:soccer", source: "skylight", title: "Soccer practice", start: at(base, 0, 17, 30), allDay: false, attendees: ["kid1"] },
    { id: "sky:dinner", source: "skylight", title: "Dinner: sheet-pan tacos", start: at(base, 0, 18, 30), allDay: false },
    // Tomorrow → +3 (look-ahead window)
    { id: "sky:library", source: "skylight", title: "Library books due — return", start: at(base, 1, 9, 0), allDay: false, attendees: ["kid2"] },
    { id: "sky:party", source: "skylight", title: "Mia's birthday party", start: at(base, 3, 14, 0), allDay: false, location: "Sky Zone", attendees: ["kid1"] },
    { id: "sky:spirit", source: "skylight", title: "Spirit day: crazy hair", start: allDay(base, 3), allDay: true, attendees: ["kid1", "kid2", "kid3"] },
    { id: "sky:form", source: "skylight", title: "Field trip permission form due", start: at(base, 1, 9, 0), allDay: false, attendees: ["kid3"] },
    // Beyond the 72h view — exercises far-out NEW detection + coverage context.
    { id: "sky:fair", source: "skylight", title: "Science fair", start: at(base, 9, 18, 0), allDay: false, attendees: ["kid2"] },
  ];

  const google: HouseholdEvent[] = [
    { id: "gcal:thomas:call", source: "google", title: "Investor call", start: at(base, 0, 9, 0), allDay: false, owner: "thomas" },
    { id: "gcal:thomas:site", source: "google", title: "Warehouse walkthrough", start: at(base, 0, 14, 0), allDay: false, owner: "thomas" },
    // Date-only starts — the real Google all-day shape (regression guard for
    // the day-keying fix; an offsetless date must stay on its own local day).
    { id: "gcal:lauren:call", source: "google", title: "On call — nights", start: addKey(base, 0), allDay: true, owner: "lauren" },
    { id: "gcal:thomas:trip", source: "google", title: "Travel — Nashville", start: addKey(base, 9), allDay: true, owner: "thomas" },
  ];

  return { skylight, google };
}

/**
 * A month of Lauren's call schedule as an ICS export, relative to `now`:
 * an overnight shift at d+5→d+6 (Thomas is free — no conflict) and a 24h call
 * at d+9 (Thomas travels that day — the demo's coverage conflict).
 */
export function buildFixtureScheduleIcs(now: Date): string {
  const base = dayKey(now, TZ);
  const compact = (k: string) => k.replace(/-/g, "");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//fixture//call-schedule//EN",
    "BEGIN:VEVENT",
    "UID:fixture-nights",
    "SUMMARY:Nights — VA",
    `DTSTART:${compact(addKey(base, 5))}T170000`,
    `DTEND:${compact(addKey(base, 6))}T080000`,
    "END:VEVENT",
    "BEGIN:VEVENT",
    "UID:fixture-call",
    "SUMMARY:Call — MICU",
    `DTSTART;VALUE=DATE:${compact(addKey(base, 9))}`,
    `DTEND;VALUE=DATE:${compact(addKey(base, 10))}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}

/** In-memory provider that serves the fixture window-filtered like the real one. */
export function makeFixtureProvider(now: Date): EventProvider {
  const { skylight, google } = buildFixtureEvents(now);
  const inWindow = (e: HouseholdEvent, startIso: string, endIso: string) => {
    const t = Date.parse(e.start);
    return t >= Date.parse(startIso) && t <= Date.parse(endIso);
  };
  return {
    async skylight(startIso, endIso) {
      return skylight.filter((e) => inWindow(e, startIso, endIso));
    },
    async google(startIso, endIso) {
      return google.filter((e) => inWindow(e, startIso, endIso));
    },
  };
}
