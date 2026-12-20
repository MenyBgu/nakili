import { randomUUID } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { calendarColor } from "@/lib/calendar-colors";
import { CALENDAR_STATE, CALENDAR_TABLE, calendarMember } from "../_shared";
import {
  calendarMode, exchangeGoogleToken, googleCalendarConfig, hasCalendarConsent, storeGoogleToken,
} from "@/lib/google-calendar-server";

const intentSchema = z.object({
  state: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  verifier: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  userId: z.uuid(), householdId: z.uuid(), memberId: z.uuid(), mode: calendarMode, expires: z.number(),
  color: calendarColor.optional(),
});

export async function GET(request: NextRequest) {
  const respond = (result: string) => {
    const response = NextResponse.redirect(new URL(`/?calendar=${result}`, request.url), 303);
    response.cookies.set(CALENDAR_STATE, "", { path: "/api/calendar/callback", maxAge: 0 });
    response.headers.set("Cache-Control", "no-store");
    response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  };
  const config = googleCalendarConfig();
  const code = request.nextUrl.searchParams.get("code");
  const cookie = request.cookies.get(CALENDAR_STATE)?.value;
  if (!config || request.nextUrl.origin !== config.origin || !cookie) return respond("failed");

  try {
    const state = intentSchema.parse(JSON.parse(Buffer.from(cookie, "base64url").toString("utf8")));
    if (state.expires < Date.now() || state.state !== request.nextUrl.searchParams.get("state")) return respond("failed");
    const auth = await calendarMember(state.householdId);
    if (!auth || auth.user.id !== state.userId || auth.member.id !== state.memberId) return respond("failed");
    if (!code) return respond(request.nextUrl.searchParams.get("error") === "access_denied" ? "cancelled" : "failed");

    const token = await exchangeGoogleToken(config, {
      grant_type: "authorization_code", code, code_verifier: state.verifier, redirect_uri: config.redirect,
    });
    if (!token.refresh_token || !hasCalendarConsent(token.scope, state.mode)) return respond("failed");
    const { error } = await auth.admin.from(CALENDAR_TABLE).upsert({
      member_id: auth.member.id, mode: state.mode,
      refresh_token: storeGoogleToken(token.refresh_token, config.key, auth.member.id),
      calendar_id: state.mode === "busy" ? "primary" : null,
      color: state.color ?? null,
      color_household_id: state.color ? state.householdId : null,
      revision: randomUUID(),
    }, { onConflict: "member_id" });
    if (error) return respond(error.code === "23505" ? "color-taken" : "failed");
    return respond(state.mode === "busy" ? "connected" : "choose");
  } catch {
    return respond("failed");
  }
}
