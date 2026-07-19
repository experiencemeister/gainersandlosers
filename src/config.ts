import type { Kid, Person } from "./types.ts";

/**
 * Static household model + runtime config. Secrets (Skylight email/password,
 * frame id) come from the environment; the people/kids are declared here so the
 * core logic has stable ids to reason about. Phone numbers default to env so no
 * real numbers live in git.
 */

export interface HouseholdConfig {
  timezone: string;
  /** The two adults who get texted. */
  adults: Person[];
  kids: Kid[];
  /**
   * Default point person for morning hand-offs. Thomas runs most mornings,
   * drop-offs and pickups (see build brief), so he's the default.
   */
  defaultPointPersonId: string;
  skylight: {
    email: string;
    password: string;
    frameId: string;
  };
  /** Phase 1 — coverage engine. */
  coverage: {
    /** Path to Lauren's call schedule (.ics export or Claude-parsed .json). */
    schedulePath: string;
    /** Whose schedule it is (person id). */
    shiftOwnerId: string;
    /** How many days ahead the weekly scan looks. */
    horizonDays: number;
    /** Optional sitter/grandparent name used in drafted texts. */
    sitterName?: string;
  };
}

function env(name: string, fallback = ""): string {
  return process.env[name] ?? fallback;
}

export function loadConfig(): HouseholdConfig {
  const thomas: Person = {
    id: "thomas",
    name: "Thomas",
    phone: env("HM_THOMAS_PHONE", "+15555550001"),
  };
  const lauren: Person = {
    id: "lauren",
    name: "Lauren",
    phone: env("HM_LAUREN_PHONE", "+15555550002"),
  };

  return {
    timezone: env("HM_TIMEZONE", "America/New_York"),
    adults: [thomas, lauren],
    kids: [
      { id: "kid1", name: env("HM_KID1_NAME", "Kid 1") },
      { id: "kid2", name: env("HM_KID2_NAME", "Kid 2") },
      { id: "kid3", name: env("HM_KID3_NAME", "Kid 3") },
    ],
    defaultPointPersonId: env("HM_DEFAULT_POINT_PERSON", "thomas"),
    skylight: {
      email: env("SKYLIGHT_EMAIL"),
      password: env("SKYLIGHT_PASSWORD"),
      frameId: env("SKYLIGHT_FRAME_ID"),
    },
    coverage: {
      schedulePath: env("HM_CALL_SCHEDULE_PATH", "./data/lauren-schedule.ics"),
      shiftOwnerId: env("HM_SHIFT_OWNER", "lauren"),
      horizonDays: Number(env("HM_COVERAGE_HORIZON_DAYS", "21")) || 21,
      sitterName: process.env.HM_SITTER_NAME,
    },
  };
}

export function personById(config: HouseholdConfig, id: string | undefined): Person | null {
  if (!id) return null;
  return config.adults.find((p) => p.id === id) ?? null;
}
