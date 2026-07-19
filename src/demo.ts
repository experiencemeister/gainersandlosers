import { loadConfig } from "./config.ts";
import { defaultDeps } from "./runtime.ts";
import { makeFixtureProvider } from "./fixtures.ts";
import { DryRunMessenger } from "./adapters/messenger.ts";
import { runMorningBrief } from "./jobs/morningBrief.ts";
import { runEveningLookahead } from "./jobs/eveningLookahead.ts";
import { runForgetProof } from "./jobs/forgetProof.ts";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * `npm run demo` — runs all three Phase 0 jobs against the fixture household so
 * you can see exactly what Thomas and Lauren would receive. Uses a throwaway
 * snapshot so the evening look-ahead shows every upcoming item as NEW.
 */
async function main(): Promise<void> {
  const config = loadConfig();
  const now = new Date();
  const snapshotPath = join(mkdtempSync(join(tmpdir(), "hm-demo-")), "snapshot.json");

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

  console.log("\n═══ end demo ═══");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
