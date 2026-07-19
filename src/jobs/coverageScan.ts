import type { JobDeps } from "../runtime.ts";
import { defaultDeps, isMain, windowIso } from "../runtime.ts";
import { broadcast } from "../adapters/messenger.ts";
import { loadCallSchedule } from "../adapters/callSchedule.ts";
import { findConflicts } from "../core/coverage.ts";
import { composeCoverageBrief, composeSitterDraft } from "../core/compose.ts";
import { personById } from "../config.ts";
import type { Brief } from "../types.ts";

/**
 * Cron job D (Phase 1) — weekly coverage scan, Sunday 5:00 PM.
 *
 * Cross-references Lauren's call schedule × Thomas's travel/commitments × kid
 * events over the horizon (default 21 days) and reports any day with no adult
 * on point — weeks ahead, not the night before. Both adults get the report
 * (including the weekly all-clear); the approver additionally gets one drafted
 * sitter text per conflict day to forward.
 */
export async function runCoverageScan(deps: JobDeps): Promise<Brief> {
  const { now, config, provider, messenger, nameOf, log } = deps;
  const tz = config.timezone;
  const horizonDays = config.coverage.horizonDays;

  const { start, end } = windowIso(now, 0, horizonDays + 1);
  const [gcal, sky, shifts] = await Promise.all([
    provider.google(start, end),
    provider.skylight(start, end),
    loadCallSchedule(config.coverage.schedulePath),
  ]);

  const conflicts = findConflicts({
    now,
    tz,
    horizonDays,
    adults: config.adults,
    shiftOwnerId: config.coverage.shiftOwnerId,
    shifts,
    googleEvents: gcal,
    skylightEvents: sky,
  });

  const brief = composeCoverageBrief(conflicts, horizonDays, tz);
  log(`[coverage] ${shifts.length} shifts loaded, ${conflicts.length} conflict day(s) in next ${horizonDays}`);
  await broadcast(messenger, config.adults, brief);

  // Sitter drafts go to the approver only — a human forwards them.
  const approver = personById(config, config.defaultPointPersonId) ?? config.adults[0];
  for (const conflict of conflicts) {
    const draft = composeSitterDraft(conflict, tz, nameOf, config.coverage.sitterName);
    await broadcast(messenger, [approver], draft);
  }

  return brief;
}

if (isMain(import.meta.url)) {
  runCoverageScan(defaultDeps()).catch((err) => {
    console.error("[coverage] fatal:", err);
    process.exitCode = 1;
  });
}
