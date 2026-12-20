import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { calendarColor } from "@/lib/calendar-colors";
import { CALENDAR_STATE, CALENDAR_TABLE, calendarError, calendarMember, originMatches } from "../_shared";
import { calendarMode, calendarScopes, googleCalendarConfig } from "@/lib/google-calendar-server";

const connect = z.object({ householdId: z.uuid(), mode: calendarMode, color: calendarColor.optional() });

export async function POST(request: Request) {
  const origin = new URL(request.url).origin;
  const failure = () => NextResponse.redirect(new URL("/?calendar=failed", origin), 303);
  const config = googleCalendarConfig();
  if (!config || !originMatches(request) || origin !== config.origin) return calendarError(403);

  try {
    const form = await request.formData();
    const options = connect.parse(Object.fromEntries(form));
    const auth = await calendarMember(options.householdId);
    if (!auth) return failure();
    const { error } = await auth.admin.from(CALENDAR_TABLE).select("member_id").eq("member_id", auth.member.id).maybeSingle();
    if (error) return failure();

    const state = randomBytes(32).toString("base64url");
    const verifier = randomBytes(32).toString("base64url");
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.search = new URLSearchParams({
      client_id: config.id,
      redirect_uri: config.redirect,
      response_type: "code",
      scope: calendarScopes[options.mode].join(" "),
      state,
      code_challenge_method: "S256",
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      access_type: "offline",
      prompt: "consent select_account",
    }).toString();
    const intent = { state, verifier, userId: auth.user.id, householdId: options.householdId,
      memberId: auth.member.id, mode: options.mode, color: options.color, expires: Date.now() + 600_000 };
    const response = NextResponse.redirect(url, 303);
    response.cookies.set(CALENDAR_STATE, Buffer.from(JSON.stringify(intent)).toString("base64url"), {
      httpOnly: true, secure: origin.startsWith("https:"), sameSite: "lax", path: "/api/calendar/callback", maxAge: 600,
    });
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch {
    return failure();
  }
}
