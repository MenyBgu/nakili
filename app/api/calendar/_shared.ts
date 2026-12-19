import { NextResponse } from "next/server";
import { findMemberForUser } from "@/app/api/access/_helpers";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";

export const CALENDAR_STATE = "argenili-calendar-state";
export const CALENDAR_TABLE = "household_google_calendars";
export const CONNECTION_COLUMNS = "member_id,mode,calendar_id,revision,refresh_token";

export function calendarJson(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export function originMatches(request: Request) {
  return request.headers.get("origin") === new URL(request.url).origin;
}

export async function calendarMember(householdId: string) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const admin = createSupabaseAdminClient();
  const { member, error } = await findMemberForUser(admin, user.id, householdId);
  if (error || !member) return null;
  return { admin, member, user };
}

export const calendarError = (status = 503) => calendarJson({
  error: status === 403 ? "אין הרשאה ליומן בבית הזה." : "היומנים לא זמינים כרגע. אפשר לנסות שוב בהמשך.",
}, status);
