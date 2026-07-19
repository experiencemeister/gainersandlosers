import { loadConfig, type HouseholdConfig } from "./config.ts";
import type { EventProvider } from "./adapters/provider.ts";
import { DryRunMessenger, IMessageBridgeMessenger, type Messenger } from "./adapters/messenger.ts";
import { makeFixtureProvider } from "./fixtures.ts";
import type { NameResolver } from "./core/compose.ts";
import { addDays } from "./core/time.ts";

/**
 * Assembles the concrete dependencies a job needs. Every job takes its deps as
 * an argument (so tests inject fixtures + a capturing messenger); the CLI
 * entrypoints call `defaultDeps()` to build the real-ish set from the
 * environment.
 *
 * Phase 0 default is deliberately safe-to-run: fixtures + dry-run delivery, so
 * `npm run brief:morning` prints a real brief anywhere. Production on the Mac
 * mini flips two switches — a live EventProvider (wired to the MCP transport)
 * and `HM_IMESSAGE_CMD` for real delivery.
 */
export interface JobDeps {
  now: Date;
  config: HouseholdConfig;
  provider: EventProvider;
  messenger: Messenger;
  snapshotPath: string;
  nameOf: NameResolver;
  log: (msg: string) => void;
}

/** Build an id→display-name resolver from the household config. */
export function makeNameResolver(config: HouseholdConfig): NameResolver {
  const map = new Map<string, string>();
  for (const a of config.adults) map.set(a.id, a.name);
  for (const k of config.kids) map.set(k.id, k.name);
  return (id) => map.get(id);
}

export function defaultDeps(overrides: Partial<JobDeps> = {}): JobDeps {
  const config = overrides.config ?? loadConfig();
  const messenger =
    overrides.messenger ??
    (process.env.HM_IMESSAGE_CMD
      ? new IMessageBridgeMessenger(process.env.HM_IMESSAGE_CMD)
      : new DryRunMessenger());
  return {
    now: overrides.now ?? new Date(),
    config,
    provider: overrides.provider ?? makeFixtureProvider(overrides.now ?? new Date()),
    messenger,
    snapshotPath: overrides.snapshotPath ?? process.env.HM_SNAPSHOT_PATH ?? "./data/snapshot.json",
    nameOf: overrides.nameOf ?? makeNameResolver(config),
    log: overrides.log ?? console.log,
  };
}

/** ISO window bounds `backDays` before `now` to `fwdDays` after. */
export function windowIso(now: Date, backDays: number, fwdDays: number): { start: string; end: string } {
  return { start: addDays(now, -backDays).toISOString(), end: addDays(now, fwdDays).toISOString() };
}

/** True when a module is the process entrypoint (ESM-safe). */
export function isMain(importMetaUrl: string): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  return importMetaUrl === `file://${entry}` || importMetaUrl.endsWith(entry);
}
