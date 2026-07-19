import { describe, it, expect } from "vitest";
import { mkdtempSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseIcs, parseScheduleJson, loadCallSchedule } from "./callSchedule.ts";

const ICS = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "BEGIN:VEVENT",
  "UID:shift-1",
  "SUMMARY:Call — MICU",
  "DTSTART;VALUE=DATE:20260730",
  "DTEND;VALUE=DATE:20260731",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:shift-2",
  "SUMMARY:Nights\\, VA hosp",
  "DTSTART;TZID=America/New_York:20260802T170000",
  "DTEND;TZID=America/New_York:20260803T080000",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

describe("parseIcs", () => {
  it("parses date-only and timed VEVENTs", () => {
    const shifts = parseIcs(ICS);
    expect(shifts).toHaveLength(2);
    expect(shifts[0]).toMatchObject({
      id: "shift-1",
      label: "Call — MICU",
      start: "2026-07-30",
      end: "2026-07-31",
      allDay: true,
    });
    expect(shifts[1]).toMatchObject({
      start: "2026-08-02T17:00:00",
      end: "2026-08-03T08:00:00",
      allDay: false,
    });
  });

  it("unescapes ICS text (\\, etc.)", () => {
    expect(parseIcs(ICS)[1].label).toBe("Nights, VA hosp");
  });

  it("unfolds continuation lines", () => {
    const folded = [
      "BEGIN:VEVENT",
      "SUMMARY:Very long ro",
      " tation name",
      "DTSTART:20260730T070000",
      "END:VEVENT",
    ].join("\r\n");
    expect(parseIcs(folded)[0].label).toBe("Very long rotation name");
  });

  it("skips events without DTSTART and tolerates garbage", () => {
    expect(parseIcs("BEGIN:VEVENT\r\nSUMMARY:no start\r\nEND:VEVENT")).toHaveLength(0);
    expect(parseIcs("complete nonsense")).toHaveLength(0);
  });

  it("handles UTC timestamps", () => {
    const utc = "BEGIN:VEVENT\r\nDTSTART:20260730T210000Z\r\nEND:VEVENT";
    expect(parseIcs(utc)[0].start).toBe("2026-07-30T21:00:00Z");
  });
});

describe("parseScheduleJson", () => {
  it("accepts {date,label} and {start,end,label} entries", () => {
    const shifts = parseScheduleJson(
      JSON.stringify([
        { date: "2026-07-30", label: "Call" },
        { start: "2026-08-02T17:00:00", end: "2026-08-03T08:00:00", label: "Nights" },
      ]),
    );
    expect(shifts).toHaveLength(2);
    expect(shifts[0].allDay).toBe(true);
    expect(shifts[1].allDay).toBe(false);
  });

  it("returns [] for malformed input instead of throwing", () => {
    expect(parseScheduleJson("not json")).toEqual([]);
    expect(parseScheduleJson('{"not":"an array"}')).toEqual([]);
    expect(parseScheduleJson('[{"junk":true}, null]')).toEqual([]);
  });
});

describe("loadCallSchedule", () => {
  it("returns [] for a missing file", async () => {
    await expect(loadCallSchedule("/nope/missing.ics")).resolves.toEqual([]);
  });

  it("picks the parser by extension", async () => {
    const dir = mkdtempSync(join(tmpdir(), "hm-sched-"));
    const icsPath = join(dir, "s.ics");
    const jsonPath = join(dir, "s.json");
    await writeFile(icsPath, ICS, "utf8");
    await writeFile(jsonPath, JSON.stringify([{ date: "2026-07-30", label: "Call" }]), "utf8");
    await expect(loadCallSchedule(icsPath)).resolves.toHaveLength(2);
    await expect(loadCallSchedule(jsonPath)).resolves.toHaveLength(1);
  });
});
