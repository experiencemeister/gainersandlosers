import type { HouseholdEvent } from "../types.ts";
import type { HouseholdConfig } from "../config.ts";
import { SkylightClient, type ToolCaller } from "./skylight.ts";
import { GoogleCalendarClient } from "./google.ts";

/**
 * The single seam the jobs pull events from. Swapping the fixture provider for
 * the live one is the only change between `npm run demo` and the real Mac mini
 * cron. Both return already-normalized HouseholdEvents.
 */
export interface EventProvider {
  skylight(startIso: string, endIso: string): Promise<HouseholdEvent[]>;
  /** All adults' Google Calendar events in the window, each tagged with owner. */
  google(startIso: string, endIso: string): Promise<HouseholdEvent[]>;
}

/** Maps each adult id to the Google calendarId to read (defaults to their email). */
export type CalendarMap = Record<string, string>;

export class LiveEventProvider implements EventProvider {
  private readonly sky: SkylightClient;
  private readonly gcal: GoogleCalendarClient;

  constructor(
    call: ToolCaller,
    private readonly config: HouseholdConfig,
    private readonly calendars: CalendarMap,
  ) {
    this.sky = new SkylightClient(call, config.skylight.frameId);
    this.gcal = new GoogleCalendarClient(call);
  }

  skylight(startIso: string, endIso: string): Promise<HouseholdEvent[]> {
    return this.sky.getEvents(startIso, endIso);
  }

  async google(startIso: string, endIso: string): Promise<HouseholdEvent[]> {
    const perAdult = await Promise.all(
      this.config.adults.map((a) => {
        const calId = this.calendars[a.id];
        if (!calId) return Promise.resolve([] as HouseholdEvent[]);
        return this.gcal.getEvents(a.id, calId, startIso, endIso);
      }),
    );
    return perAdult.flat();
  }
}
