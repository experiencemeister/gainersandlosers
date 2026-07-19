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
  ];

  const google: HouseholdEvent[] = [
    { id: "gcal:thomas:call", source: "google", title: "Investor call", start: at(base, 0, 9, 0), allDay: false, owner: "thomas" },
    { id: "gcal:thomas:site", source: "google", title: "Warehouse walkthrough", start: at(base, 0, 14, 0), allDay: false, owner: "thomas" },
    { id: "gcal:lauren:call", source: "google", title: "On call — nights", start: allDay(base, 0), allDay: true, owner: "lauren" },
  ];

  return { skylight, google };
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
