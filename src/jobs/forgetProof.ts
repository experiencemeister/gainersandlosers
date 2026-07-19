import type { JobDeps } from "../runtime.ts";
import { defaultDeps, isMain, windowIso } from "../runtime.ts";
import { broadcast } from "../adapters/messenger.ts";
import { buildNudges, composeForgetProof } from "../core/compose.ts";
import { classifyEvents } from "../core/classify.ts";
import type { Brief } from "../types.ts";

/**
 * Cron job C — Forget-proofing. Classify upcoming Skylight events for prep
 * implications (gift / outfit / form / food / supply) and nudge on the
 * T-minus days each implies. Returns null (and sends nothing) on a quiet day —
 * silence is the correct output when there's no prep due.
 */
export async function runForgetProof(deps: JobDeps): Promise<Brief | null> {
  const { now, config, provider, messenger, log } = deps;
  const tz = config.timezone;

  // Look out 8 days so the T-7 form window is covered.
  const { start, end } = windowIso(now, 0, 8);
  const sky = await provider.skylight(start, end);

  const classified = classifyEvents(sky);
  const nudges = buildNudges(classified, now, tz);
  const brief = composeForgetProof(nudges);

  log(`[forgetproof] ${classified.filter((e) => e.prep).length} prep events, ${nudges.length} due today`);
  if (!brief) {
    log("[forgetproof] nothing due — no message sent");
    return null;
  }
  await broadcast(messenger, config.adults, brief);
  return brief;
}

if (isMain(import.meta.url)) {
  runForgetProof(defaultDeps()).catch((err) => {
    console.error("[forgetproof] fatal:", err);
    process.exitCode = 1;
  });
}
