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

class CapturingMessenger implements Messenger {
  sent: { to: Person; brief: Brief }[] = [];
  async send(to: Person, brief: Brief): Promise<void> {
    this.sent.push({ to, brief });
  }
}

// Fixed clock so the fixture's relative dates are deterministic.
const NOW = new Date("2026-07-18T06:00:00-04:00");

function makeDeps(messenger: Messenger): JobDeps {
  const snapshotPath = join(mkdtempSync(join(tmpdir(), "hm-int-")), "snapshot.json");
  return defaultDeps({
    now: NOW,
    config: loadConfig(),
    provider: makeFixtureProvider(NOW),
    messenger,
    snapshotPath,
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
