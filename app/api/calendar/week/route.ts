import { z } from "zod";
import { addCalendarDays, calendarBoundary, isCalendarDate, withoutRedundantBusyEvents } from "@/lib/calendar";
import {
  getCalendarAccessToken, googleCalendarConfig, readGoogleWeek, type CalendarConnection,
} from "@/lib/google-calendar-server";
import { CALENDAR_TABLE, CONNECTION_COLUMNS, calendarError, calendarJson, calendarMember } from "../_shared";

const query = z.object({ household: z.uuid(), start: z.string().refine(isCalendarDate) });

export async function GET(request: Request) {
  const config = googleCalendarConfig();
  const input = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!config || !input.success) return calendarError(403);

  try {
    const { household, start } = input.data;
    const auth = await calendarMember(household);
    if (!auth) return calendarError(403);
    const scope = () => auth.admin.from(CALENDAR_TABLE);
    const [house, connections] = await Promise.all([
      auth.admin.from("households").select("timezone").eq("id", household).single(),
      scope().select(`${CONNECTION_COLUMNS},household_members!household_google_calendars_member_id_fkey!inner(household_id)`)
        .eq("household_members.household_id", household).not("calendar_id", "is", null)
        .returns<CalendarConnection[]>(),
    ]);
    if (house.error || connections.error) return calendarError();
    if (!connections.data.length) return calendarJson({ events: [], incomplete: false });
    const timezone = house.data.timezone;
    const from = calendarBoundary(start, timezone).toISOString();
    const to = calendarBoundary(addCalendarDays(start, 7), timezone).toISOString();
    const settled = await Promise.all(connections.data.map(async (connection) => {
      try {
        const token = await getCalendarAccessToken(config, connection);
        const events = await readGoogleWeek(token, connection, from, to, timezone);
        return { connection, events, failed: false };
      } catch {
        return { connection, events: [], failed: true };
      }
    }));

    // A disconnect or removal that happened during the Google request must not leak stale events.
    const [current, stillMember] = await Promise.all([
      scope().select("member_id,revision,color,household_members!household_google_calendars_member_id_fkey!inner(household_id)")
        .eq("household_members.household_id", household).not("calendar_id", "is", null),
      calendarMember(household),
    ]);
    if (!stillMember) return calendarError(403);
    if (current.error) return calendarError();
    const revisions = new Map(current.data.map((row) => [row.member_id, row]));
    const active = settled.filter(({ connection }) => revisions.get(connection.member_id)?.revision === connection.revision);
    return calendarJson({
      events: withoutRedundantBusyEvents(active.flatMap(({ events, connection }) => {
        const color = revisions.get(connection.member_id)?.color;
        return color ? events.map((event) => ({ ...event, color })) : events;
      })),
      incomplete: active.some((item) => item.failed),
    });
  } catch {
    return calendarError();
  }
}
