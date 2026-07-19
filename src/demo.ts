import { loadConfig } from "./config.ts";
import { defaultDeps } from "./runtime.ts";
import { makeFixtureProvider, buildFixtureScheduleIcs } from "./fixtures.ts";
import { DryRunMessenger } from "./adapters/messenger.ts";
import { runMorningBrief } from "./jobs/morningBrief.ts";
import { runEveningLookahead } from "./jobs/eveningLookahead.ts";
import { runForgetProof } from "./jobs/forgetProof.ts";
import { runCoverageScan } from "./jobs/coverageScan.ts";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * `npm run demo` — runs all four jobs against the fixture household so you can
 * see exactly what Thomas and Lauren would receive. Uses a throwaway snapshot
 * (so the evening look-ahead shows every upcoming item as NEW) and a fixture
 * call-schedule ICS (so the coverage scan has a conflict to find).
 */
async function main(): Promise<void> {
  const config = loadConfig();
  const now = new Date();
  const workDir = mkdtempSync(join(tmpdir(), "hm-demo-"));
  const snapshotPath = join(workDir, "snapshot.json");

  const schedulePath = join(workDir, "lauren-schedule.ics");
  writeFileSync(schedulePath, buildFixtureScheduleIcs(now), "utf8");
  config.coverage.schedulePath = schedulePath;

  const deps = defaultDeps({
    now,
    config,
    provider: makeFixtureProvider(now),
    messenger: new DryRunMessenger(),
    snapshotPath,
    log: (m) => console.log(`  ${m}`),
  });

  console.log("═══ Household Manager — Phase 0 demo ═══");
  console.log(`Timezone: ${config.timezone} · Adults: ${config.adults.map((a) => a.name).join(" & ")}\n`);

  console.log("▶ Cron A — Morning brief (6:00 AM)");
  await runMorningBrief(deps);

  console.log("\n▶ Cron B — Evening look-ahead (8:30 PM)");
  await runEveningLookahead(deps);

  console.log("\n▶ Cron C — Forget-proofing nudges");
  const fp = await runForgetProof(deps);
  if (!fp) console.log("  (nothing due today)");

  console.log("\n▶ Cron D — Weekly coverage scan (Sun 5:00 PM)");
  await runCoverageScan(deps);

  console.log("\n═══ end demo ═══");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
