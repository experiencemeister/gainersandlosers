import type {
  Brief,
  ClassifiedEvent,
  DayCoverage,
  HouseholdEvent,
  Person,
  PointOfContact,
} from "../types.ts";
import { dayLabel, eventDayKey, daysBetweenKeys, compactTime, weekdayShort, monthDay } from "./time.ts";
import { makeBrief, truncate as clip } from "./format.ts";

/**
 * Message composition — the actual product surface of Phase 0. Every function
 * here is pure: given normalized events + resolved context, it returns a Brief.
 * The delivery tone is fixed by the brief: five lines max, scannable on a lock
 * screen, no fluff.
 */

/** Resolves an attendee id (kid or adult) to a short display name. */
export type NameResolver = (id: string) => string | undefined;

const EVENT_LABEL_MAX = 46;

/** One compact event token: "3:30p Soccer (Ava)" or "Dinner: tacos". */
function eventToken(event: HouseholdEvent, tz: string, nameOf: NameResolver): string {
  const time = event.allDay ? "" : compactTime(event.start, tz) + " ";
  let who = "";
  const kids = (event.attendees ?? [])
    .map((id) => nameOf(id))
    .filter((n): n is string => Boolean(n));
  if (kids.length === 1) who = ` (${kids[0]})`;
  else if (kids.length > 1) who = ` (${kids.length})`;
  return clip(`${time}${event.title}${who}`, EVENT_LABEL_MAX);
}

/** Sort by start instant, all-day first within a day. */
function byStart(a: HouseholdEvent, b: HouseholdEvent): number {
  if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
  return a.start.localeCompare(b.start);
}

function summarizeEvents(events: HouseholdEvent[], tz: string, nameOf: NameResolver): string {
  if (events.length === 0) return "";
  return [...events].sort(byStart).map((e) => eventToken(e, tz, nameOf)).join(" • ");
}

/** Find a planned dinner among today's Skylight events (meal-plan proxy). */
function findDinner(events: HouseholdEvent[]): HouseholdEvent | null {
  return events.find((e) => /\bdinner\b|\bmeal\b|\bsupper\b/i.test(e.title)) ?? null;
}

/** One-line summary of a single adult's own day. */
function adultLine(person: Person, googleEvents: HouseholdEvent[], tz: string, todayKey: string): string {
  const mine = googleEvents
    .filter((e) => e.owner === person.id && eventDayKey(e.start, tz) === todayKey)
    .sort(byStart);
  if (mine.length === 0) return `${person.name}: clear`;
  const summary = mine
    .map((e) => (e.allDay ? e.title : `${compactTime(e.start, tz)} ${e.title}`))
    .join(", ");
  return clip(`${person.name}: ${summary}`, 60);
}

export interface MorningContext {
  now: Date;
  tz: string;
  adults: Person[];
  skylightToday: HouseholdEvent[];
  googleToday: HouseholdEvent[];
  poc: PointOfContact;
  nameOf: NameResolver;
}

/** Cron job A — the 6:00 AM household brief. */
export function composeMorningBrief(ctx: MorningContext): Brief {
  const { now, tz, skylightToday, googleToday, poc, adults, nameOf } = ctx;
  const todayKey = eventDayKey(now.toISOString(), tz);
  const lines: string[] = [];

  lines.push(`☀️ ${dayLabel(now, tz)}`);

  const dinner = findDinner(skylightToday);
  const familyEvents = skylightToday.filter((e) => e !== dinner);
  const familySummary = summarizeEvents(familyEvents, tz, nameOf);
  lines.push(familySummary ? `📅 ${familySummary}` : "📅 No Skylight events today");

  for (const adult of adults) {
    lines.push(adultLine(adult, googleToday, tz, todayKey));
  }

  if (poc.gap) {
    lines.push(`⚠️ ${poc.gap}`);
  } else {
    const name = poc.dropoff?.name ?? "TBD";
    const dinnerNote = dinner ? ` • 🍽️ ${clip(dinner.title, 28)}` : "";
    lines.push(`🚗 On point: ${name}${dinnerNote}`);
  }

  return makeBrief("morning", lines);
}

export interface EveningContext {
  now: Date;
  tz: string;
  /** Skylight events across the next 72h window (tomorrow .. +3 days). */
  upcoming: HouseholdEvent[];
  /** Events flagged NEW-since-last-seen. */
  newEvents: HouseholdEvent[];
  nameOf: NameResolver;
}

/** Cron job B — the 8:30 PM look-ahead over the next 72 hours. */
export function composeEveningLookahead(ctx: EveningContext): Brief {
  const { now, tz, upcoming, newEvents, nameOf } = ctx;
  const todayKey = eventDayKey(now.toISOString(), tz);
  const lines: string[] = [];
  lines.push("🌙 Next 72h");

  // Group upcoming by local day, tomorrow first, and render one line per day.
  const byDay = new Map<string, HouseholdEvent[]>();
  for (const e of upcoming) {
    const k = eventDayKey(e.start, tz);
    if (daysBetweenKeys(todayKey, k) < 1) continue; // only tomorrow onward
    (byDay.get(k) ?? byDay.set(k, []).get(k)!).push(e);
  }

  const dayKeys = [...byDay.keys()].sort();
  for (const k of dayKeys) {
    const label = dayLabel(new Date(k + "T12:00:00Z"), tz);
    const summary = summarizeEvents(byDay.get(k)!, tz, nameOf);
    lines.push(`${label}: ${summary}`);
  }
  if (dayKeys.length === 0) lines.push("Nothing on the Skylight for the next 3 days");

  if (newEvents.length > 0) {
    // Weekday label within this week; explicit date beyond it (a bare "Tue"
    // twelve days out would read as this coming Tuesday).
    const newSummary = newEvents
      .map((e) => {
        const k = eventDayKey(e.start, tz);
        const when = daysBetweenKeys(todayKey, k) <= 6 ? weekdayShort(k, tz) : monthDay(k, tz);
        return `${clip(e.title, 30)} (${when})`;
      })
      .join("; ");
    lines.push(`🆕 NEW: ${clip(newSummary, 90)}`);
  }

  return makeBrief("evening", lines);
}

/** One forget-proofing nudge line for a classified, due event. */
export interface Nudge {
  eventId: string;
  tMinus: number;
  line: string;
}

/**
 * Cron job C — forget-proofing. For each classified event, emit a nudge on the
 * days-before listed in its prep implication (T-3 / T-1, forms also T-7).
 */
export function buildNudges(
  events: ClassifiedEvent[],
  now: Date,
  tz: string,
): Nudge[] {
  const todayKey = eventDayKey(now.toISOString(), tz);
  const nudges: Nudge[] = [];
  for (const e of events) {
    if (!e.prep) continue;
    const daysUntil = daysBetweenKeys(todayKey, eventDayKey(e.start, tz));
    if (daysUntil < 0) continue;
    if (!e.prep.leadDays.includes(daysUntil)) continue;
    const whenWord = daysUntil === 0 ? "TODAY" : daysUntil === 1 ? "TOMORROW" : `in ${daysUntil}d`;
    nudges.push({
      eventId: e.id,
      tMinus: daysUntil,
      line: `T-${daysUntil} ${clip(e.title, 34)} (${whenWord}) → ${e.prep.action}`,
    });
  }
  // Most urgent first.
  nudges.sort((a, b) => a.tMinus - b.tMinus);
  return nudges;
}

export function composeForgetProof(nudges: Nudge[]): Brief | null {
  if (nudges.length === 0) return null;
  const lines = ["🔔 Prep heads-up", ...nudges.map((n) => n.line)];
  return makeBrief("forgetproof", lines);
}

/**
 * Cron job D (Phase 1) — the weekly coverage scan report. Always sent, even
 * when clear: the all-clear is what builds trust that the watcher is watching.
 */
export function composeCoverageBrief(
  conflicts: DayCoverage[],
  horizonDays: number,
  tz: string,
): Brief {
  const lines: string[] = [`🗓️ Coverage check — next ${horizonDays} days`];
  if (conflicts.length === 0) {
    lines.push("✅ Every day has an adult on point. Nothing to arrange.");
    return makeBrief("coverage", lines);
  }
  for (const c of conflicts) {
    const why = c.out.map((o) => `${o.name}: ${clip(o.reason, 20)}`).join("; ");
    const kids = c.kidEvents.length > 0 ? ` — ${c.kidEvents.length} kid event(s)` : "";
    lines.push(`⚠️ ${weekdayShort(c.dayKey, tz)} ${monthDay(c.dayKey, tz)}: no adult (${why})${kids}`);
  }
  lines.push("Sitter draft(s) follow — forward if they look right.");
  return makeBrief("coverage", lines);
}

/**
 * The auto-drafted babysitter/grandparent text for one conflict day. Sent to
 * the approver only (not broadcast) — a human forwards it; the watcher never
 * texts a sitter directly.
 */
export function composeSitterDraft(
  conflict: DayCoverage,
  tz: string,
  nameOf: NameResolver,
  sitterName?: string,
): Brief {
  const day = `${weekdayShort(conflict.dayKey, tz)} ${monthDay(conflict.dayKey, tz)}`;
  const why = conflict.out.map((o) => `${o.name} is out (${clip(o.reason, 24)})`).join(" and ");
  const kidBits = conflict.kidEvents
    .map((e) => eventToken(e, tz, nameOf))
    .join(", ");
  const logistics = kidBits ? ` On the kids' schedule: ${kidBits}.` : "";
  const greeting = sitterName ? `Hi ${sitterName}!` : "Hi!";
  const body = `${greeting} Any chance you could cover the kids on ${day}? ${why}.${logistics} Thank you so much!`;
  return makeBrief("sitter", [`📝 Sitter draft for ${day} — forward if good:`, `"${clip(body, 300)}"`]);
}
