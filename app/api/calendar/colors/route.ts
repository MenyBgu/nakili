import { z } from "zod";
import { calendarColor } from "@/lib/calendar-colors";
import { googleCalendarConfig } from "@/lib/google-calendar-server";
import { CALENDAR_TABLE, calendarError, calendarJson, calendarMember, originMatches } from "../_shared";

const uuid = z.uuid();
const change = z.object({ householdId: uuid, memberId: uuid, color: calendarColor.nullable() });

export async function GET(request: Request) {
  const household = uuid.safeParse(new URL(request.url).searchParams.get("household"));
  if (!googleCalendarConfig() || !household.success) return calendarError(403);
  try {
    const auth = await calendarMember(household.data);
    if (auth?.member.role !== "owner") return calendarError(403);
    const result = await auth.admin.from(CALENDAR_TABLE)
      .select("member_id,color,household_members!household_google_calendars_member_id_fkey!inner(household_id)")
      .eq("household_members.household_id", household.data);
    if (result.error) return calendarError();
    return calendarJson({ colors: result.data.map(({ member_id, color }) => ({ memberId: member_id, color })) });
  } catch {
    return calendarError();
  }
}

export async function PUT(request: Request) {
  if (!googleCalendarConfig() || !originMatches(request)) return calendarError(403);
  try {
    const body = change.safeParse(await request.json());
    if (!body.success) return calendarError(400);
    const { householdId, memberId, color } = body.data;
    const auth = await calendarMember(householdId);
    if (auth?.member.role !== "owner") return calendarError(403);

    const target = await auth.admin.from("household_members").select("id")
      .eq("id", memberId).eq("household_id", householdId).maybeSingle();
    if (target.error) return calendarError();
    if (!target.data) return calendarError(403);

    const query = auth.admin.from(CALENDAR_TABLE)
      .update({ color, color_household_id: color ? householdId : null }).eq("member_id", memberId);
    // The database checks the target household when assigning a color. For clearing,
    // constrain the update to an existing assignment in that household.
    const saved = await (color ? query : query.eq("color_household_id", householdId))
      .select("color").maybeSingle();
    if (saved.error?.code === "23505") return calendarJson({ error: "הצבע הזה כבר בשימוש בבית." }, 409);
    if (saved.error?.code === "23503") return calendarError(403);
    if (saved.error) return calendarError();
    if (!saved.data) return calendarJson({ error: "היומן או הצבע כבר לא זמינים. רעננו ונסו שוב." }, 409);
    return calendarJson({ color: saved.data.color });
  } catch {
    return calendarError();
  }
}
