import type { Brief } from "../types.ts";

/** Hard cap on lines so every brief stays scannable on a lock screen. */
export const MAX_BRIEF_LINES = 5;

export function truncate(s: string, max: number): string {
  const clean = s.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return clean.slice(0, Math.max(0, max - 1)).trimEnd() + "…";
}

/**
 * Cap a list of lines. If there are more than `max`, keep `max - 1` and replace
 * the tail with a "+N more" summary so nothing is silently dropped.
 */
export function capLines(lines: string[], max: number = MAX_BRIEF_LINES): string[] {
  const nonEmpty = lines.filter((l) => l.trim().length > 0);
  if (nonEmpty.length <= max) return nonEmpty;
  const kept = nonEmpty.slice(0, max - 1);
  const hiddenCount = nonEmpty.length - kept.length;
  kept.push(`…+${hiddenCount} more`);
  return kept;
}

export function makeBrief(kind: Brief["kind"], lines: string[]): Brief {
  const capped = capLines(lines);
  return { kind, lines: capped, text: capped.join("\n") };
}
