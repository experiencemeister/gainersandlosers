import type { JobDeps } from "../runtime.ts";
import { defaultDeps, isMain, windowIso } from "../runtime.ts";
import { broadcast } from "../adapters/messenger.ts";
import { composeEveningLookahead } from "../core/compose.ts";
import { detectNewEvents } from "../core/diff.ts";
import { knownIds, loadSnapshot, recordSeen, saveSnapshot } from "../store/snapshot.ts";
import { eventDayKey, daysBetweenKeys } from "../core/time.ts";
import type { Brief } from "../types.ts";

/**
 * Cron job B — Evening look-ahead, 8:30 PM. Tomorrow + next 72h from Skylight;
 * anything added since we last looked is flagged "NEW:". State lives in the
 * snapshot file so a re-run (or a shifted event) doesn't cry wolf.
 */
export async function runEveningLookahead(deps: JobDeps): Promise<Brief> {
  const { now, config, provider, messenger, snapshotPath, nameOf, log } = deps;
  const tz = config.timezone;
  const todayKey = eventDayKey(now.toISOString(), tz);

  const { start, end } = windowIso(now, 0, 4);
  const sky = await provider.skylight(start, end);

  // Only tomorrow .. +3 days.
  const upcoming = sky.filter((e) => {
    const d = daysBetweenKeys(todayKey, eventDayKey(e.start, tz));
    return d >= 1 && d <= 3;
  });

  const snapshot = await loadSnapshot(snapshotPath);
  const newEvents = detectNewEvents(upcoming, knownIds(snapshot));

  const brief = composeEveningLookahead({ now, tz, upcoming, newEvents, nameOf });

  // Persist everything we saw in this window so tomorrow's diff is accurate.
  const updated = recordSeen(snapshot, sky.map((e) => e.id), now.toISOString());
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
