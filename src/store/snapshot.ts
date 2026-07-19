import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";

/**
 * Tiny durable memory for the watcher: which Skylight event ids we've already
 * seen, and when we first saw each. Used by NEW-detection so a re-added or
 * shifted event doesn't re-alarm every night. A flat JSON file on the Mac mini
 * is plenty — no database in Phase 0.
 */

export interface Snapshot {
  /** eventId -> ISO timestamp of first sighting. */
  firstSeen: Record<string, string>;
  /** ISO timestamp of the last write. */
  updatedAt: string;
}

const EMPTY: Snapshot = { firstSeen: {}, updatedAt: "" };

export async function loadSnapshot(path: string): Promise<Snapshot> {
  try {
    const raw = await readFile(path, "utf8");
    const parsed = JSON.parse(raw) as Partial<Snapshot>;
    return { firstSeen: parsed.firstSeen ?? {}, updatedAt: parsed.updatedAt ?? "" };
  } catch {
    // Missing or corrupt snapshot => start fresh. Never let the watcher crash
    // on a bad memory file; a false "NEW" is cheaper than a skipped brief.
    return { ...EMPTY, firstSeen: {} };
  }
}

export async function saveSnapshot(path: string, snapshot: Snapshot): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(snapshot, null, 2), "utf8");
}

export function knownIds(snapshot: Snapshot): Set<string> {
  return new Set(Object.keys(snapshot.firstSeen));
}

/** Record any not-yet-seen ids as first-seen at `nowIso`. Returns a new snapshot. */
export function recordSeen(snapshot: Snapshot, ids: string[], nowIso: string): Snapshot {
  const firstSeen = { ...snapshot.firstSeen };
  for (const id of ids) {
    if (!firstSeen[id]) firstSeen[id] = nowIso;
  }
  return { firstSeen, updatedAt: nowIso };
}

/**
 * Drop entries that are no longer being fetched (`keepIds`) AND were first seen
 * before `beforeIso` — i.e. events long past. Keeps the snapshot file from
 * growing forever while never forgetting a still-upcoming event (those are
 * always in `keepIds`, so re-flagging a known event as NEW is impossible).
 */
export function pruneSnapshot(
  snapshot: Snapshot,
  keepIds: ReadonlySet<string>,
  beforeIso: string,
): Snapshot {
  const firstSeen: Record<string, string> = {};
  for (const [id, ts] of Object.entries(snapshot.firstSeen)) {
    if (keepIds.has(id) || ts >= beforeIso) firstSeen[id] = ts;
  }
  return { firstSeen, updatedAt: snapshot.updatedAt };
}
