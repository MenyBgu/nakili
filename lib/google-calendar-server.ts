import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { z } from "zod";
import { isCalendarDate, type CalendarEvent } from "@/lib/calendar";

const GOOGLE_API = "https://www.googleapis.com/calendar/v3";
const SCOPE = "https://www.googleapis.com/auth/";
export const calendarMode = z.enum(["busy", "titles"]);
export type CalendarMode = z.infer<typeof calendarMode>;
export const calendarScopes = {
  busy: [`${SCOPE}calendar.freebusy`],
  titles: [`${SCOPE}calendar.events.owned.readonly`, `${SCOPE}calendar.calendarlist.readonly`],
};

export type CalendarConnection = {
  member_id: string;
  mode: CalendarMode;
  calendar_id: string | null;
  revision: string;
  refresh_token: string;
};

export function googleCalendarConfig() {
  const { GOOGLE_CALENDAR_CLIENT_ID: id, GOOGLE_CALENDAR_CLIENT_SECRET: secret,
    GOOGLE_CALENDAR_TOKEN_KEY: encodedKey, GOOGLE_CALENDAR_REDIRECT_URI: redirect } = process.env;
  if (!id || !secret || !encodedKey || !redirect) return null;
  try {
    const url = new URL(redirect);
    const key = Buffer.from(encodedKey, "base64");
    if (key.length !== 32 || url.pathname !== "/api/calendar/callback" || url.search || url.hash
      || (url.protocol !== "https:" && !(url.hostname === "localhost" && url.protocol === "http:"))) return null;
    return { id, secret, key, redirect: url.href, origin: url.origin };
  } catch {
    return null;
  }
}

type Config = NonNullable<ReturnType<typeof googleCalendarConfig>>;

export function storeGoogleToken(value: string, key: Buffer, memberId: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(memberId));
  const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}

function openGoogleToken(value: string, key: Buffer, memberId: string) {
  const bytes = Buffer.from(value, "base64");
  const cipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, 12));
  cipher.setAAD(Buffer.from(memberId));
  cipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString("utf8");
}

export class GoogleCalendarError extends Error {
  constructor(readonly reconnect = false) { super("Google Calendar unavailable"); }
}

const tokenResult = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  expires_in: z.number().positive(),
  scope: z.string().optional(),
});

export async function exchangeGoogleToken(config: Config, values: Record<string, string>) {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ client_id: config.id, client_secret: config.secret, ...values }),
    signal: AbortSignal.timeout(6000),
    cache: "no-store",
  });
  const result = await response.json();
  if (!response.ok) throw new GoogleCalendarError(result?.error === "invalid_grant");
  return tokenResult.parse(result);
}

export function hasCalendarConsent(scope: string | undefined, mode: CalendarMode) {
  const granted = new Set((scope ?? "").split(/\s+/));
  return calendarScopes[mode].every((required) => granted.has(required));
}

const tokenCache = new Map<string, { token: string; expires: number }>();
const inFlight = new Map<string, Promise<string>>();

export async function getCalendarAccessToken(config: Config, row: CalendarConnection) {
  const cacheKey = `${row.member_id}:${row.revision}`;
  const saved = tokenCache.get(cacheKey);
  if (saved && saved.expires > Date.now()) return saved.token;
  const pending = inFlight.get(cacheKey);
  if (pending) return pending;
  const load = (async () => {
    const refresh = openGoogleToken(row.refresh_token, config.key, row.member_id);
    const token = await exchangeGoogleToken(config, { grant_type: "refresh_token", refresh_token: refresh });
    if (tokenCache.size >= 128) {
      const first = tokenCache.keys().next().value;
      if (first) tokenCache.delete(first);
    }
    tokenCache.set(cacheKey, { token: token.access_token, expires: Date.now() + (token.expires_in - 60) * 1000 });
    return token.access_token;
  })();
  inFlight.set(cacheKey, load);
  try {
    return await load;
  } finally {
    inFlight.delete(cacheKey);
  }
}

async function calendarRequest(token: string, resource: string, payload?: Record<string, unknown>) {
  const response = await fetch(`${GOOGLE_API}/${resource}`, {
    method: payload ? "POST" : "GET",
    headers: { Authorization: `Bearer ${token}`, ...(payload && { "Content-Type": "application/json" }) },
    body: payload ? JSON.stringify(payload) : undefined,
    signal: AbortSignal.timeout(6000),
    cache: "no-store",
  });
  if (!response.ok) throw new GoogleCalendarError([401, 403, 404, 410].includes(response.status));
  return response.json();
}

const calendarItem = z.object({
  id: z.string().min(1), summary: z.string().optional(), summaryOverride: z.string().optional(),
  primary: z.boolean().optional(), accessRole: z.string(),
});

export async function ownCalendars(token: string) {
  const results: { id: string; label: string }[] = [];
  let pageToken: string | undefined;
  for (let count = 0; count < 4; count += 1) {
    const params = new URLSearchParams({ minAccessRole: "owner", maxResults: "100",
      fields: "nextPageToken,items(id,summary,summaryOverride,primary,accessRole)" });
    if (pageToken) params.set("pageToken", pageToken);
    const page = z.object({ items: z.array(calendarItem).default([]), nextPageToken: z.string().optional() })
      .parse(await calendarRequest(token, `users/me/calendarList?${params}`));
    for (const item of page.items) {
      if (item.accessRole === "owner") {
        results.push({ id: item.id, label: item.summaryOverride || item.summary || (item.primary ? "היומן הראשי" : "יומן ללא שם") });
      }
    }
    pageToken = page.nextPageToken;
    if (!pageToken) return results;
  }
  throw new GoogleCalendarError();
}

export async function ownsCalendar(token: string, id: string) {
  const entry = await calendarRequest(token, `users/me/calendarList/${encodeURIComponent(id)}?fields=accessRole`);
  return entry.accessRole === "owner";
}

const range = z.object({ start: z.iso.datetime({ offset: true }), end: z.iso.datetime({ offset: true }) });
const eventTime = z.object({ date: z.string().optional(), dateTime: z.string().optional() });
const googleEvent = z.object({
  start: eventTime.optional(), end: eventTime.optional(), summary: z.string().optional(),
  status: z.string().optional(), visibility: z.string().optional(),
});

export function normalizeGoogleEvent(event: z.infer<typeof googleEvent>, memberId: string): CalendarEvent | null {
  if (event.status === "cancelled") return null;
  const allDay = Boolean(event.start?.date && event.end?.date);
  const start = allDay ? event.start?.date : event.start?.dateTime;
  const end = allDay ? event.end?.date : event.end?.dateTime;
  if (!start || !end || (allDay
    ? !isCalendarDate(start) || !isCalendarDate(end) || start >= end
    : !(Date.parse(start) < Date.parse(end)))) return null;
  const hidden = event.visibility === "private" || event.visibility === "confidential";
  return {
    memberId, allDay,
    start: allDay ? start : new Date(start).toISOString(),
    end: allDay ? end : new Date(end).toISOString(),
    title: hidden ? null : event.summary?.trim().slice(0, 200) || null,
  };
}

export async function readGoogleWeek(token: string, row: CalendarConnection, timeMin: string, timeMax: string, timezone: string) {
  if (row.mode === "busy") {
    const result = z.object({ calendars: z.record(z.string(), z.object({
      busy: z.array(range).optional(), errors: z.array(z.unknown()).optional(),
    })) }).parse(await calendarRequest(token, "freeBusy", { timeMin, timeMax, items: [{ id: "primary" }] }));
    const calendar = Object.values(result.calendars)[0];
    if (!calendar || calendar.errors?.length || !calendar.busy) throw new GoogleCalendarError(true);
    return calendar.busy.map(({ start, end }) => ({
      start: new Date(start).toISOString(), end: new Date(end).toISOString(),
      memberId: row.member_id, allDay: false, title: null,
    }));
  }
  if (!row.calendar_id) return [];
  // Sharing a title is allowed only while this is still the member's own calendar.
  const owned = ownsCalendar(token, row.calendar_id);
  owned.catch(() => undefined);
  const results: CalendarEvent[] = [];
  let pageToken: string | undefined;
  for (let count = 0; count < 4; count += 1) {
    const params = new URLSearchParams({ timeMin, timeMax, timeZone: timezone, singleEvents: "true",
      orderBy: "startTime", maxResults: "250", fields: "nextPageToken,items(summary,start,end,visibility,status)" });
    if (pageToken) params.set("pageToken", pageToken);
    const page = z.object({ items: z.array(googleEvent).default([]), nextPageToken: z.string().optional() })
      .parse(await calendarRequest(token, `calendars/${encodeURIComponent(row.calendar_id)}/events?${params}`));
    results.push(...page.items.flatMap((item) => normalizeGoogleEvent(item, row.member_id) ?? []));
    pageToken = page.nextPageToken;
    if (!pageToken) break;
  }
  if (!await owned) throw new GoogleCalendarError(true);
  if (pageToken) throw new GoogleCalendarError();
  return results;
}
