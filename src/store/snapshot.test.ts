import { describe, it, expect } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadSnapshot, saveSnapshot, knownIds, recordSeen, pruneSnapshot } from "./snapshot.ts";
import { detectNewEvents } from "../core/diff.ts";
import type { HouseholdEvent } from "../types.ts";

function tmpPath(): string {
  return join(mkdtempSync(join(tmpdir(), "hm-snap-")), "snapshot.json");
}

const ev = (id: string): HouseholdEvent => ({
  id,
  source: "skylight",
  title: id,
  start: "2026-07-20T09:00:00-04:00",
  allDay: false,
});

describe("snapshot store", () => {
  it("returns an empty snapshot for a missing file", async () => {
    const snap = await loadSnapshot(join(tmpdir(), "does-not-exist-xyz.json"));
    expect(knownIds(snap).size).toBe(0);
  });

  it("round-trips seen ids and drives NEW-detection", async () => {
    const path = tmpPath();

    // First look: everything is new.
    let snap = await loadSnapshot(path);
    const day1 = [ev("a"), ev("b")];
    expect(detectNewEvents(day1, knownIds(snap))).toHaveLength(2);
    snap = recordSeen(snap, day1.map((e) => e.id), "2026-07-19T20:30:00Z");
    await saveSnapshot(path, snap);

    // Second look next day: only the genuinely-added event is new.
    const reloaded = await loadSnapshot(path);
    const day2 = [ev("a"), ev("b"), ev("c")];
    const fresh = detectNewEvents(day2, knownIds(reloaded));
    expect(fresh.map((e) => e.id)).toEqual(["c"]);
  });

  it("recordSeen preserves the original first-seen timestamp", () => {
    let snap = recordSeen({ firstSeen: {}, updatedAt: "" }, ["a"], "2026-07-19T00:00:00Z");
    snap = recordSeen(snap, ["a", "b"], "2026-07-20T00:00:00Z");
    expect(snap.firstSeen.a).toBe("2026-07-19T00:00:00Z");
    expect(snap.firstSeen.b).toBe("2026-07-20T00:00:00Z");
  });

  it("pruneSnapshot ages out past events but never a still-fetched id", () => {
    const snap = {
      firstSeen: {
        old_gone: "2026-01-01T00:00:00Z", // long past, no longer fetched → drop
        old_kept: "2026-01-01T00:00:00Z", // long past but still fetched → keep
        recent: "2026-07-10T00:00:00Z", // recent, not fetched → keep (grace)
      },
      updatedAt: "x",
    };
    const pruned = pruneSnapshot(snap, new Set(["old_kept"]), "2026-05-01T00:00:00Z");
    expect(Object.keys(pruned.firstSeen).sort()).toEqual(["old_kept", "recent"]);
  });

  it("recovers from a corrupt snapshot file without throwing", async () => {
    const path = tmpPath();
    await saveSnapshot(path, { firstSeen: { a: "x" }, updatedAt: "x" });
    const { writeFile } = await import("node:fs/promises");
    await writeFile(path, "{ not valid json", "utf8");
    const snap = await loadSnapshot(path);
    expect(knownIds(snap).size).toBe(0);
  });
});
