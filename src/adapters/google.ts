import type { HouseholdEvent } from "../types.ts";
import type { ToolCaller } from "./skylight.ts";

/**
 * Google Calendar adapter. The Google Calendar MCP is already in the Donna
 * stack, so like Skylight this is a thin, defensive normalizer over an injected
 * ToolCaller. Each adult's calendar is fetched under their own `owner` id so
 * the morning brief can render "Thomas: ..." / "Lauren: ..." lines and the
 * coverage heuristic can see all-day travel / on-call blocks.
 */

function pick(obj: Record<string, unknown>, keys: string[]): string | undefined {
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return undefined;
}

export function normalizeGoogleEvent(raw: unknown, owner: string): HouseholdEvent | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const id = pick(o, ["id", "iCalUID", "eventId"]);
  if (!id) return null;

  // Google nests start/end as { dateTime } (timed) or { date } (all-day).
  const startObj = (o.start ?? {}) as Record<string, unknown>;
  const endObj = (o.end ?? {}) as Record<string, unknown>;
  const timedStart = pick(startObj, ["dateTime"]);
  const allDayStart = pick(startObj, ["date"]);
  const start = timedStart ?? allDayStart ?? pick(o, ["start", "startTime"]);
  if (!start) return null;

  const allDay = !timedStart && Boolean(allDayStart);
  const end = pick(endObj, ["dateTime", "date"]) ?? pick(o, ["end", "endTime"]);
  const title = pick(o, ["summary", "title", "name"]) ?? "(busy)";
  const location = pick(o, ["location"]);

  return {
    id: `gcal:${owner}:${id}`,
    source: "google",
    title,
    start,
    end,
    allDay,
    owner,
    location,
  };
}

export function normalizeGoogleList(raw: unknown, owner: string): HouseholdEvent[] {
  let arr: unknown[] = [];
  if (Array.isArray(raw)) arr = raw;
  else if (raw && typeof raw === "object") {
    const o = raw as Record<string, unknown>;
    const candidate = o.items ?? o.events ?? o.data;
    if (Array.isArray(candidate)) arr = candidate;
  }
  return arr.map((e) => normalizeGoogleEvent(e, owner)).filter((e): e is HouseholdEvent => e !== null);
}

export class GoogleCalendarClient {
  constructor(private readonly call: ToolCaller) {}

  /** Events for one owner (calendarId) in [startIso, endIso]. */
  async getEvents(owner: string, calendarId: string, startIso: string, endIso: string): Promise<HouseholdEvent[]> {
    try {
      const raw = await this.call("list_events", {
        calendarId,
        timeMin: startIso,
        timeMax: endIso,
        singleEvents: true,
        orderBy: "startTime",
      });
      return normalizeGoogleList(raw, owner);
    } catch (err) {
      console.error(`[gcal] getEvents(${owner}) failed:`, (err as Error)?.message ?? err);
      return [];
    }
  }
}
