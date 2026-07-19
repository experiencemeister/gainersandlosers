import { readFile } from "node:fs/promises";
import type { CallShift } from "../types.ts";

/**
 * Lauren's residency call schedule (Phase 1).
 *
 * Two sources, one output shape:
 *
 *   1. **ICS** — an Amion/QGenda calendar export or subscription feed saved to
 *      disk. Parsed by the minimal VEVENT parser below (line unfolding,
 *      DTSTART/DTEND in DATE or DATE-TIME form). Times without a Z/offset are
 *      treated as floating local — the hospital's timezone is the household's,
 *      so this is correct for OSU + Columbus.
 *   2. **JSON fallback** — when only a forwarded schedule email/PDF exists,
 *      Claude parses it once a month into a JSON array and saves it to the same
 *      path. Shapes accepted per entry: {date, label} for an all-day entry, or
 *      {start, end?, label} for a timed one.
 *
 * `loadCallSchedule` picks the parser by file extension and returns [] for a
 * missing file — no schedule on disk simply means the coverage engine runs
 * without Lauren's shifts (Phase 0 behavior).
 */

// ---------- ICS parsing ----------

/** RFC 5545 line unfolding: a line starting with space/tab continues the previous one. */
function unfoldIcsLines(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    if ((line.startsWith(" ") || line.startsWith("\t")) && out.length > 0) {
      out[out.length - 1] += line.slice(1);
    } else if (line.length > 0) {
      out.push(line);
    }
  }
  return out;
}

/** "20260730" → "2026-07-30"; "20260730T170000(Z)" → ISO-ish local/UTC timestamp. */
function icsDateToIso(value: string): { iso: string; isDate: boolean } | null {
  const dateOnly = /^(\d{4})(\d{2})(\d{2})$/.exec(value);
  if (dateOnly) return { iso: `${dateOnly[1]}-${dateOnly[2]}-${dateOnly[3]}`, isDate: true };
  const dateTime = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(value);
  if (dateTime) {
    const [, y, mo, d, h, mi, s, z] = dateTime;
    return { iso: `${y}-${mo}-${d}T${h}:${mi}:${s}${z}`, isDate: false };
  }
  return null;
}

/** ICS TEXT unescaping per RFC 5545 (\\n, \\, \; \,). */
function unescapeIcsText(value: string): string {
  return value
    .replace(/\\n/gi, " ")
    .replace(/\\([\\;,])/g, "$1")
    .trim();
}

export function parseIcs(text: string): CallShift[] {
  const shifts: CallShift[] = [];
  let current: Partial<Record<"uid" | "summary" | "dtstart" | "dtend", string>> | null = null;
  let dtstartIsDate = false;

  for (const line of unfoldIcsLines(text)) {
    if (line === "BEGIN:VEVENT") {
      current = {};
      dtstartIsDate = false;
      continue;
    }
    if (line === "END:VEVENT") {
      if (current?.dtstart) {
        const idx = shifts.length;
        shifts.push({
          id: current.uid ?? `ics:${current.dtstart}:${idx}`,
          label: current.summary ?? "(unlabeled shift)",
          start: current.dtstart,
          end: current.dtend,
          allDay: dtstartIsDate,
        });
      }
      current = null;
      continue;
    }
    if (!current) continue;

    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const [name] = line.slice(0, colon).split(";");
    const value = line.slice(colon + 1).trim();

    switch (name.toUpperCase()) {
      case "UID":
        current.uid = value;
        break;
      case "SUMMARY":
        current.summary = unescapeIcsText(value);
        break;
      case "DTSTART": {
        const parsed = icsDateToIso(value);
        if (parsed) {
          current.dtstart = parsed.iso;
          dtstartIsDate = parsed.isDate;
        }
        break;
      }
      case "DTEND": {
        const parsed = icsDateToIso(value);
        if (parsed) current.dtend = parsed.iso;
        break;
      }
    }
  }
  return shifts;
}

// ---------- JSON fallback ----------

export function parseScheduleJson(text: string): CallShift[] {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];

  const shifts: CallShift[] = [];
  for (const [i, item] of raw.entries()) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const label = typeof o.label === "string" && o.label.trim() ? o.label.trim() : "Call";
    const date = typeof o.date === "string" ? o.date : undefined;
    const start = typeof o.start === "string" ? o.start : undefined;
    const end = typeof o.end === "string" ? o.end : undefined;
    if (date) {
      shifts.push({ id: `json:${date}:${i}`, label, start: date, allDay: true });
    } else if (start) {
      shifts.push({ id: `json:${start}:${i}`, label, start, end, allDay: !start.includes("T") });
    }
  }
  return shifts;
}

// ---------- Loader ----------

export async function loadCallSchedule(path: string): Promise<CallShift[]> {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch {
    return []; // no schedule file yet — run without it
  }
  try {
    return path.endsWith(".json") ? parseScheduleJson(text) : parseIcs(text);
  } catch (err) {
    console.error(`[schedule] failed to parse ${path}:`, (err as Error)?.message ?? err);
    return [];
  }
}
