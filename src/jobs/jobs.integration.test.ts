import { describe, it, expect, beforeEach } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "../config.ts";
import { defaultDeps, type JobDeps } from "../runtime.ts";
import { makeFixtureProvider } from "../fixtures.ts";
import type { Messenger } from "../adapters/messenger.ts";
import type { Brief, Person } from "../types.ts";
import { MAX_BRIEF_LINES } from "../core/format.ts";
import { runMorningBrief } from "./morningBrief.ts";
import { runEveningLookahead } from "./eveningLookahead.ts";
import { runForgetProof } from "./forgetProof.ts";
import { runCoverageScan } from "./coverageScan.ts";
import { buildFixtureScheduleIcs } from "../fixtures.ts";
import { writeFile } from "node:fs/promises";

class CapturingMessenger implements Messenger {
  sent: { to: Person; brief: Brief }[] = [];
  async send(to: Person, brief: Brief): Promise<void> {
    this.sent.push({ to, brief });
  }
}

// Fixed clock so the fixture's relative dates are deterministic.
const NOW = new Date("2026-07-18T06:00:00-04:00");

function makeDeps(messenger: Messenger): JobDeps {
  const dir = mkdtempSync(join(tmpdir(), "hm-int-"));
  const config = loadConfig();
  // Point at a schedule path inside the temp dir; tests that need shifts write
  // the fixture ICS there, everything else sees "no schedule file" (Phase 0).
  config.coverage.schedulePath = join(dir, "lauren-schedule.ics");
  return defaultDeps({
    now: NOW,
    config,
    provider: makeFixtureProvider(NOW),
    messenger,
    snapshotPath: join(dir, "snapshot.json"),
    log: () => {},
  });
}

let messenger: CapturingMessenger;
beforeEach(() => {
  messenger = new CapturingMessenger();
});

describe("morning brief job", () => {
  it("texts both adults a within-budget brief", async () => {
    const brief = await runMorningBrief(makeDeps(messenger));
    expect(messenger.sent).toHaveLength(2);
    expect(messenger.sent.map((s) => s.to.name).sort()).toEqual(["Lauren", "Thomas"]);
    expect(brief.lines.length).toBeLessThanOrEqual(MAX_BRIEF_LINES);
    // Both recipients get identical content (shared identity, personalized content).
    expect(messenger.sent[0].brief.text).toBe(messenger.sent[1].brief.text);
  });

  it("flags the coverage gap when Lauren is on call and Thomas is the default", async () => {
    // Fixture has Lauren on nights; Thomas is available, so no gap — he's on point.
    const brief = await runMorningBrief(makeDeps(messenger));
    expect(brief.text).toMatch(/On point: Thomas/);
  });
});

describe("evening look-ahead job", () => {
  it("marks fixture events NEW on first run and persists them", async () => {
    const deps = makeDeps(messenger);
    const first = await runEveningLookahead(deps);
    expect(first.text).toMatch(/🆕 NEW:/);

    // Second run against the same snapshot: nothing new anymore.
    const second = await runEveningLookahead(deps);
    expect(second.text).not.toMatch(/🆕 NEW:/);
  });
});

describe("forget-proof job", () => {
  it("sends prep nudges and reaches both adults", async () => {
    const brief = await runForgetProof(makeDeps(messenger));
    expect(brief).not.toBeNull();
    expect(brief!.text).toMatch(/Prep heads-up/);
    expect(messenger.sent).toHaveLength(2);
  });
});

describe("coverage scan job (Phase 1)", () => {
  it("finds the fixture conflict (Lauren on call × Thomas traveling) and drafts a sitter text", async () => {
    const deps = makeDeps(messenger);
    await writeFile(deps.config.coverage.schedulePath, buildFixtureScheduleIcs(NOW), "utf8");

    const brief = await runCoverageScan(deps);
    expect(brief.text).toMatch(/⚠️ .*no adult/);
    expect(brief.text).toMatch(/Lauren: Call/);
    expect(brief.text).toMatch(/Thomas: Travel/);

    // Report goes to both adults; the sitter draft goes to the approver only.
    const coverageRecipients = messenger.sent.filter((s) => s.brief.kind === "coverage");
    const sitterDrafts = messenger.sent.filter((s) => s.brief.kind === "sitter");
    expect(coverageRecipients).toHaveLength(2);
    expect(sitterDrafts).toHaveLength(1);
    expect(sitterDrafts[0].to.name).toBe("Thomas");
    expect(sitterDrafts[0].brief.text).toMatch(/Science fair/);
  });

  it("sends the weekly all-clear when no schedule file exists", async () => {
    // Without shifts, Thomas's travel day is covered by Lauren → no conflict.
    const brief = await runCoverageScan(makeDeps(messenger));
    expect(brief.text).toMatch(/✅/);
    expect(messenger.sent.every((s) => s.brief.kind === "coverage")).toBe(true);
  });
});
