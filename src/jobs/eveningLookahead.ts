import type { JobDeps } from "../runtime.ts";
import { defaultDeps, isMain, windowIso } from "../runtime.ts";
import { broadcast } from "../adapters/messenger.ts";
import { composeEveningLookahead } from "../core/compose.ts";
import { detectNewEvents } from "../core/diff.ts";
import { knownIds, loadSnapshot, pruneSnapshot, recordSeen, saveSnapshot } from "../store/snapshot.ts";
import { eventDayKey, daysBetweenKeys, addDays } from "../core/time.ts";
import type { Brief } from "../types.ts";

/**
 * Cron job B — Evening look-ahead, 8:30 PM. Tomorrow + next 72h from Skylight
 * in the day-by-day lines; anything added since we last looked — however far
 * out — is flagged "NEW:" the same evening. State lives in the snapshot file so
 * a re-run (or a shifted event) doesn't cry wolf.
 *
 * The fetch window (14 days) is wider than the display window (3 days) on
 * purpose: NEW-detection must see an event the evening it's added, not when it
 * wanders into the 72h view — otherwise a party added two weeks out would slip
 * into the schedule without ever being announced.
 */
const FETCH_DAYS = 14;

export async function runEveningLookahead(deps: JobDeps): Promise<Brief> {
  const { now, config, provider, messenger, snapshotPath, nameOf, log } = deps;
  const tz = config.timezone;
  const todayKey = eventDayKey(now.toISOString(), tz);

  const { start, end } = windowIso(now, 0, FETCH_DAYS);
  const sky = await provider.skylight(start, end);

  // Day-by-day lines cover tomorrow .. +3 days only.
  const upcoming = sky.filter((e) => {
    const d = daysBetweenKeys(todayKey, eventDayKey(e.start, tz));
    return d >= 1 && d <= 3;
  });

  const snapshot = await loadSnapshot(snapshotPath);
  const future = sky.filter((e) => daysBetweenKeys(todayKey, eventDayKey(e.start, tz)) >= 1);
  const newEvents = detectNewEvents(future, knownIds(snapshot));

  const brief = composeEveningLookahead({ now, tz, upcoming, newEvents, nameOf });

  // Persist everything we saw, and let long-past entries age out.
  const currentIds = new Set(sky.map((e) => e.id));
  const pruned = pruneSnapshot(snapshot, currentIds, addDays(now, -60).toISOString());
  const updated = recordSeen(pruned, sky.map((e) => e.id), now.toISOString());
  await saveSnapshot(snapshotPath, updated);

  log(`[evening] ${upcoming.length} upcoming, ${newEvents.length} new`);
  await broadcast(messenger, config.adults, brief);
  return brief;
}

if (isMain(import.meta.url)) {
  runEveningLookahead(defaultDeps()).catch((err) => {
    console.error("[evening] fatal:", err);
    process.exitCode = 1;
  });
}
