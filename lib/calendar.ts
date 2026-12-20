import type { CalendarColor } from "@/lib/calendar-colors";

export type CalendarEvent = {
  memberId: string;
  color?: CalendarColor | null;
  title: string | null;
  start: string;
  end: string;
  allDay: boolean;
};

export function withoutRedundantBusyEvents(events: CalendarEvent[]) {
  const slot = ({ memberId, allDay, start, end }: CalendarEvent) =>
    JSON.stringify([memberId, allDay, allDay ? start : Date.parse(start), allDay ? end : Date.parse(end)]);
  const titledSlots = new Set(events.filter(({ title }) => title).map(slot));
  if (!titledSlots.size) return events;
  return events.filter((event) => event.title || !titledSlots.has(slot(event)));
}

type ExportEvent = {
  id: string;
  title: string;
  date: string;
  time?: string;
  timezone: string;
};

export function isCalendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function addCalendarDays(value: string, days: number) {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function wallFormatter(timezone: string) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  });
}

function wallTime(date: Date, formatter: Intl.DateTimeFormat) {
  const values = Object.fromEntries(formatter.formatToParts(date).map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}T${values.hour}:${values.minute}:${values.second}`;
}

export function calendarInstant(date: string, time: string, timezone: string) {
  if (!isCalendarDate(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const formatter = wallFormatter(timezone);
  const target = `${date}T${time}:00`;
  const targetMs = Date.parse(`${target}Z`);
  const day = 86_400_000;
  // Sample the offsets surrounding a clock change, then verify the exact local time.
  for (const sample of [targetMs - day, targetMs + day]) {
    const offset = Date.parse(`${wallTime(new Date(sample), formatter)}Z`) - sample;
    const candidate = new Date(targetMs - offset);
    if (wallTime(candidate, formatter) === target) return candidate;
  }
  return null;
}

export function calendarDayEvents(events: CalendarEvent[], day: string, timezone: string) {
  const start = calendarBoundary(day, timezone).getTime();
  const end = calendarBoundary(addCalendarDays(day, 1), timezone).getTime();
  return events.filter((event) => event.allDay
    ? event.start <= day && event.end > day
    : Date.parse(event.start) < end && Date.parse(event.end) > start)
    .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start));
}

export function calendarBoundary(day: string, timezone: string) {
  // Some time zones move their clock at midnight. Use the first valid hour.
  for (const time of ["00:00", "01:00", "02:00", "03:00"]) {
    const instant = calendarInstant(day, time, timezone);
    if (instant) return instant;
  }
  throw new Error("Invalid calendar day");
}

const compactDate = (date: string) => date.replaceAll("-", "");
const compactInstant = (date: Date) => date.toISOString().replace(/[-:]|\.\d{3}/g, "");

function eventRange(event: ExportEvent) {
  if (!isCalendarDate(event.date)) return null;
  if (!event.time) {
    return [compactDate(event.date), compactDate(addCalendarDays(event.date, 1))];
  }
  const start = calendarInstant(event.date, event.time, event.timezone);
  return start && [compactInstant(start), compactInstant(new Date(start.getTime() + 3_600_000))];
}

export function googleCalendarLink(event: ExportEvent) {
  const range = eventRange(event);
  if (!range) return null;
  const url = new URL("https://calendar.google.com/calendar/render");
  url.search = new URLSearchParams({ action: "TEMPLATE", text: event.title, dates: range.join("/") }).toString();
  return url.href;
}

function fold(line: string) {
  const encoder = new TextEncoder();
  let bytes = 0;
  let result = "";
  for (const character of line) {
    const length = encoder.encode(character).length;
    if (bytes + length > 75) {
      result += "\r\n ";
      bytes = 1;
    }
    result += character;
    bytes += length;
  }
  return result;
}

export function calendarFile(event: ExportEvent, now = new Date()) {
  const range = eventRange(event);
  if (!range) return null;
  const title = event.title.replaceAll("\\", "\\\\").replace(/\r\n|\r|\n/g, "\\n").replace(/[,;]/g, "\\$&");
  const dateType = event.time ? "" : ";VALUE=DATE";
  const id = event.id.replace(/[^a-zA-Z0-9_-]/g, "_");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Argeni-Li//Calendar Export//HE", "BEGIN:VEVENT",
    `UID:${id}-${event.date}@argenili`, `DTSTAMP:${compactInstant(now)}`, `SUMMARY:${title}`,
    `DTSTART${dateType}:${range[0]}`, `DTEND${dateType}:${range[1]}`, "END:VEVENT", "END:VCALENDAR", "",
  ].map(fold).join("\r\n");
}
