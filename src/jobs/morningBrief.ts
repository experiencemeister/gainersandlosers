import type { JobDeps } from "../runtime.ts";
import { defaultDeps, isMain, windowIso } from "../runtime.ts";
import { broadcast } from "../adapters/messenger.ts";
import { loadCallSchedule } from "../adapters/callSchedule.ts";
import { composeMorningBrief } from "../core/compose.ts";
import { shiftUnavailability } from "../core/coverage.ts";
import { resolvePointOfContact } from "../core/pointPerson.ts";
import { eventDayKey } from "../core/time.ts";
import type { Brief, HouseholdEvent } from "../types.ts";

/**
 * Cron job A — Morning household brief, 6:00 AM, both phones.
 * Today's Skylight events + each spouse's calendar + who's on point + dinner.
 */
export async function runMorningBrief(deps: JobDeps): Promise<Brief> {
  const { now, config, provider, messenger, nameOf, log } = deps;
  const tz = config.timezone;
  const todayKey = eventDayKey(now.toISOString(), tz);

  // Fetch a generous window and filter to the local day — avoids brittle
  // local-midnight math across DST/offsets.
  const { start, end } = windowIso(now, 1, 2);
  const [sky, gcal] = await Promise.all([provider.skylight(start, end), provider.google(start, end)]);

  const skylightToday = sky.filter((e) => eventDayKey(e.start, tz) === todayKey);
  const googleToday = gcal.filter((e) => eventDayKey(e.start, tz) === todayKey);

  // Phase 1: if Lauren's ingested call schedule covers today, feed it into the
  // point-person heuristic as a synthetic all-day block ("on call" matches the
  // shared unavailability keywords). No schedule file → Phase 0 behavior.
  const shifts = await loadCallSchedule(config.coverage.schedulePath);
  const todayShift = shiftUnavailability(shifts, tz).get(todayKey);
  const pocEvents: HouseholdEvent[] = todayShift
    ? [
        ...gcal,
        {
          id: `shift:${todayKey}`,
          source: "google",
          title: `On call — ${todayShift}`,
          start: todayKey,
          allDay: true,
          owner: config.coverage.shiftOwnerId,
        },
      ]
    : gcal;
  const poc = resolvePointOfContact(config, todayKey, pocEvents);

  const brief = composeMorningBrief({
    now,
    tz,
    adults: config.adults,
    skylightToday,
    googleToday,
    poc,
    nameOf,
  });

  log(`[morning] ${skylightToday.length} Skylight + ${googleToday.length} calendar events`);
  await broadcast(messenger, config.adults, brief);
  return brief;
}

if (isMain(import.meta.url)) {
  runMorningBrief(defaultDeps()).catch((err) => {
    console.error("[morning] fatal:", err);
    process.exitCode = 1;
  });
}
