import type { HouseholdEvent } from "../types.ts";

/**
 * Skylight adapter.
 *
 * The Skylight API is reverse-engineered (via `@eaglebyte/skylight-mcp`) and
 * *will* drift — field names, nesting, and auth can all change without notice.
 * So this module does two defensive things:
 *
 *   1. It never talks to a process directly. The MCP tools are reached through
 *      an injected `ToolCaller`, so the real transport (the Donna agent's MCP
 *      client) is swappable and the whole thing is unit-testable.
 *   2. `normalizeSkylightEvent` treats every field as optional and probes the
 *      several shapes the payload has been seen in, returning `null` rather than
 *      throwing when an item is unusable. One bad event must never sink a brief.
 */

/** Minimal transport: call an MCP tool by name, get back arbitrary JSON. */
export type ToolCaller = (tool: string, args: Record<string, unknown>) => Promise<unknown>;

function str(v: unknown): string | undefined {
  if (typeof v === "string" && v.trim()) return v.trim();
  if (typeof v === "number") return String(v);
  return undefined;
}

function firstStr(obj: Record<string, unknown>, keys: string[]): string | undefined {
  for (const k of keys) {
    const s = str(obj[k]);
    if (s !== undefined) return s;
  }
  return undefined;
}

function bool(v: unknown): boolean {
  return v === true || v === "true" || v === 1 || v === "1";
}

/**
 * Coerce one raw Skylight calendar item into a HouseholdEvent, or null if it
 * lacks the two things we can't do without: an id and a start.
 */
export function normalizeSkylightEvent(raw: unknown): HouseholdEvent | null {
  if (!raw || typeof raw !== "object") return null;
  // Skylight has been seen wrapping the payload as { id, type, attributes: {...} }.
  const top = raw as Record<string, unknown>;
  const attrs =
    top.attributes && typeof top.attributes === "object"
      ? (top.attributes as Record<string, unknown>)
      : top;

  const id = firstStr(top, ["id", "uuid"]) ?? firstStr(attrs, ["id", "uuid", "event_id"]);
  const start = firstStr(attrs, ["starts_at", "start_time", "start", "start_at", "startsAt", "date"]);
  if (!id || !start) return null;

  const title =
    firstStr(attrs, ["summary", "title", "name", "label", "description"]) ?? "(untitled)";
  const end = firstStr(attrs, ["ends_at", "end_time", "end", "end_at", "endsAt"]);
  const allDay = bool(attrs.all_day ?? attrs.allDay ?? attrs.is_all_day);
  const location = firstStr(attrs, ["location", "place", "where"]);

  // Attendees / assignees can be an array of ids, names, or objects.
  const rawAttendees = attrs.attendees ?? attrs.assignees ?? attrs.people ?? attrs.members;
  let attendees: string[] | undefined;
  if (Array.isArray(rawAttendees)) {
    attendees = rawAttendees
      .map((a) => (typeof a === "object" && a ? firstStr(a as Record<string, unknown>, ["id", "name", "label"]) : str(a)))
      .filter((x): x is string => Boolean(x));
    if (attendees.length === 0) attendees = undefined;
  }

  return { id: `sky:${id}`, source: "skylight", title, start, end, allDay, location, attendees };
}

export function normalizeSkylightList(raw: unknown): HouseholdEvent[] {
  // The list may arrive as an array, or { data: [...] }, or { events: [...] }.
  let arr: unknown[] = [];
  if (Array.isArray(raw)) arr = raw;
  else if (raw && typeof raw === "object") {
    const o = raw as Record<string, unknown>;
    const candidate = o.data ?? o.events ?? o.items ?? o.results;
    if (Array.isArray(candidate)) arr = candidate;
  }
  return arr.map(normalizeSkylightEvent).filter((e): e is HouseholdEvent => e !== null);
}

/**
 * Thin client over the Skylight MCP tools. Tool names follow the
 * `@eaglebyte/skylight-mcp` surface; adjust the names here if the package
 * renames them — this is the single choke point.
 */
export class SkylightClient {
  constructor(
    private readonly call: ToolCaller,
    private readonly frameId: string,
  ) {}

  /** Fetch calendar events in an inclusive [startIso, endIso] window. */
  async getEvents(startIso: string, endIso: string): Promise<HouseholdEvent[]> {
    try {
      const raw = await this.call("get_calendar_events", {
        frame_id: this.frameId,
        start: startIso,
        end: endIso,
      });
      return normalizeSkylightList(raw);
    } catch (err) {
      // Degrade, don't crash: a missing brief is worse than an empty one, and
      // the job layer logs the failure so a flaky API surfaces without paging.
      console.error("[skylight] getEvents failed:", (err as Error)?.message ?? err);
      return [];
    }
  }
}
