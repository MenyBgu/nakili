import { randomUUID } from "node:crypto";
import { z } from "zod";
import { calendarColor } from "@/lib/calendar-colors";
import {
  getCalendarAccessToken, GoogleCalendarError, googleCalendarConfig, ownCalendars, ownsCalendar,
  type CalendarConnection,
} from "@/lib/google-calendar-server";
import { CALENDAR_STATE, CALENDAR_TABLE, CONNECTION_COLUMNS, calendarError, calendarJson, calendarMember, originMatches } from "./_shared";

const uuid = z.uuid();
const selection = z.object({ householdId: uuid, calendarId: z.string().min(1).max(1024), revision: uuid });
const colorSelection = z.object({ householdId: uuid, color: calendarColor });

export async function GET(request: Request) {
  const config = googleCalendarConfig();
  const household = uuid.safeParse(new URL(request.url).searchParams.get("household"));
  if (!config || !household.success) return calendarError(403);
  try {
    const auth = await calendarMember(household.data);
    if (!auth) return calendarError(403);
    const [result, others] = await Promise.all([
      auth.admin.from(CALENDAR_TABLE).select(`${CONNECTION_COLUMNS},color`).eq("member_id", auth.member.id)
        .maybeSingle<CalendarConnection & { color: string | null }>(),
      auth.admin.from(CALENDAR_TABLE).select("color").eq("color_household_id", household.data)
        .neq("member_id", auth.member.id),
    ]);
    if (result.error || others.error) return calendarError();
    const row = result.data;
    const colors = { color: row?.color ?? null, takenColors: others.data.map(({ color }) => color) };
    if (!row) return calendarJson({ status: "unconnected", ...colors });
    try {
      if (row.mode === "busy") {
        await getCalendarAccessToken(config, row);
        return calendarJson({ status: "busy", ...colors });
      }
      const token = await getCalendarAccessToken(config, row);
      if (row.calendar_id && !await ownsCalendar(token, row.calendar_id)) return calendarJson({ status: "reconnect" });
      const choices = row.calendar_id ? [] : await ownCalendars(token);
      return calendarJson({ status: row.calendar_id ? "titles" : "choose", revision: row.revision, choices, ...colors });
    } catch (error) {
      return error instanceof GoogleCalendarError && error.reconnect ? calendarJson({ status: "reconnect" }) : calendarError();
    }
  } catch {
    return calendarError();
  }
}

export async function PATCH(request: Request) {
  const config = googleCalendarConfig();
  if (!config || !originMatches(request)) return calendarError(403);
  try {
    const body = selection.parse(await request.json());
    const auth = await calendarMember(body.householdId);
    if (!auth) return calendarError(403);
    const result = await auth.admin.from(CALENDAR_TABLE).select(CONNECTION_COLUMNS)
      .eq("member_id", auth.member.id).eq("mode", "titles").eq("revision", body.revision)
      .maybeSingle<CalendarConnection>();
    if (result.error) return calendarError();
    if (!result.data || result.data.calendar_id) return calendarJson({ error: "החיבור השתנה. רעננו ונסו שוב." }, 409);
    const token = await getCalendarAccessToken(config, result.data);
    if (!await ownsCalendar(token, body.calendarId)) return calendarError(403);
    const saved = await auth.admin.from(CALENDAR_TABLE).update({ calendar_id: body.calendarId, revision: randomUUID() })
      .eq("member_id", auth.member.id).eq("revision", body.revision).select("member_id").maybeSingle();
    if (saved.error || !saved.data) return calendarError();
    return calendarJson({ status: "titles" });
  } catch {
    return calendarError();
  }
}

export async function DELETE(request: Request) {
  if (!originMatches(request)) return calendarError(403);
  const household = uuid.safeParse(new URL(request.url).searchParams.get("household"));
  if (!household.success) return calendarError(403);
  try {
    const auth = await calendarMember(household.data);
    if (!auth) return calendarError(403);
    const removed = await auth.admin.from(CALENDAR_TABLE).delete().eq("member_id", auth.member.id);
    if (removed.error) return calendarError();
    const response = calendarJson({ status: "unconnected" });
    response.cookies.set(CALENDAR_STATE, "", { path: "/api/calendar/callback", maxAge: 0 });
    return response;
  } catch {
    return calendarError();
  }
}

export async function PUT(request: Request) {
  if (!googleCalendarConfig() || !originMatches(request)) return calendarError(403);
  try {
    const body = colorSelection.safeParse(await request.json());
    if (!body.success) return calendarError(400);
    const { householdId, color } = body.data;
    const auth = await calendarMember(householdId);
    if (!auth) return calendarError(403);
    const saved = await auth.admin.from(CALENDAR_TABLE)
      .update({ color, color_household_id: householdId }).eq("member_id", auth.member.id)
      .select("color").maybeSingle();
    if (saved.error?.code === "23505") return calendarJson({ error: "הצבע הזה כבר בשימוש בבית." }, 409);
    if (saved.error || !saved.data) return calendarError();
    return calendarJson({ color: saved.data.color });
  } catch {
    return calendarError();
  }
}
