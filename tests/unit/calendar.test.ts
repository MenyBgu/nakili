import { describe, expect, it } from "vitest";
import {
  addCalendarDays, calendarDayEvents, calendarFile, calendarInstant, googleCalendarLink, isCalendarDate,
} from "@/lib/calendar";
import { hasCalendarConsent, normalizeGoogleEvent } from "@/lib/google-calendar-server";
import { weeklyCalendarColorCounts } from "@/lib/calendar-colors";

const timezone = "Asia/Jerusalem";
const task = { id: "task-1", title: "איסוף חבילה", date: "2026-01-31", timezone };

describe("calendar export", () => {
  it("uses an exclusive end date and exports only the selected occurrence", () => {
    const url = new URL(googleCalendarLink(task)!);
    expect(url.searchParams.get("dates")).toBe("20260131/20260201");
    expect(url.searchParams.get("text")).toBe(task.title);
    const ics = calendarFile(task)!;
    expect(ics).toContain("DTSTART;VALUE=DATE:20260131\r\nDTEND;VALUE=DATE:20260201");
    expect(ics).toContain("UID:task-1-2026-01-31@argenili");
    expect(ics).not.toContain("RRULE");
  });

  it("uses the household timezone, including summer time", () => {
    const summer = { ...task, date: "2026-07-14", time: "16:30" };
    expect(new URL(googleCalendarLink(summer)!).searchParams.get("dates"))
      .toBe("20260714T133000Z/20260714T143000Z");
    expect(calendarFile({ ...task, time: "23:30" }))
      .toContain("DTSTART:20260131T213000Z\r\nDTEND:20260131T223000Z");
    expect(calendarInstant("2026-03-27", "02:30", timezone)).toBeNull();
    expect(calendarInstant("2026-10-25", "01:30", timezone)?.toISOString()).toBe("2026-10-24T22:30:00.000Z");
  });

  it("escapes ICS control characters and folds by UTF-8 bytes", () => {
    const text = `${"משימה ".repeat(20)}\\;,\nEND:VEVENT`;
    const contents = calendarFile({ ...task, title: text })!;
    expect(contents.replaceAll("\r\n ", "")).toContain("\\\\\\;\\,\\nEND:VEVENT");
    expect(contents.split("\r\n").filter((line) => line === "END:VEVENT")).toHaveLength(1);
    expect(contents.split("\r\n").every((line) => new TextEncoder().encode(line).length <= 75)).toBe(true);
    expect(isCalendarDate("2026-02-29")).toBe(false);
    expect(addCalendarDays("2028-02-28", 1)).toBe("2028-02-29");
  });
});

describe("calendar sharing", () => {
  it("counts a multiday event once in the weekly colors but skips unassigned colors", () => {
    const red = { memberId: "a", start: "2026-07-14", end: "2026-07-16", allDay: true, title: null, color: "red" as const };
    const blue = { ...red, memberId: "b", start: "2026-07-15", color: "blue" as const };
    const noColor = { ...red, memberId: "c", color: null };
    const days = ["2026-07-14", "2026-07-15"].map((day) => calendarDayEvents([red, blue, noColor], day, timezone));
    expect(weeklyCalendarColorCounts(days)).toEqual([{ color: "red", count: 1 }, { color: "blue", count: 1 }]);
    expect(weeklyCalendarColorCounts([[]])).toEqual([]);
  });

  it("keeps all-day dates exclusive and shows timed events crossing midnight on both days", () => {
    const allDay = { memberId: "a", start: "2026-07-14", end: "2026-07-15", allDay: true, title: "טיול" };
    const overnight = {
      memberId: "b", start: "2026-07-14T20:30:00Z", end: "2026-07-14T21:30:00Z", allDay: false, title: null,
    };
    const endsAtMidnight = { ...overnight, end: "2026-07-14T21:00:00Z" };
    expect(calendarDayEvents([overnight, allDay], "2026-07-14", timezone)).toEqual([allDay, overnight]);
    expect(calendarDayEvents([allDay, overnight, endsAtMidnight], "2026-07-15", timezone)).toEqual([overnight]);
  });

  it("never passes private titles through and drops cancelled or broken events", () => {
    const event = { start: { date: "2026-06-02" }, end: { date: "2026-06-03" }, summary: "פרטי" };
    expect(normalizeGoogleEvent({ ...event, visibility: "private" }, "member")?.title).toBeNull();
    expect(normalizeGoogleEvent({ ...event, visibility: "confidential" }, "member")?.title).toBeNull();
    expect(normalizeGoogleEvent({ ...event, status: "cancelled" }, "member")).toBeNull();
    expect(normalizeGoogleEvent({ ...event, end: event.start }, "member")).toBeNull();
    expect(normalizeGoogleEvent(event, "member")).toEqual({
      memberId: "member", start: "2026-06-02", end: "2026-06-03", allDay: true, title: "פרטי",
    });
  });

  it("requires consent for each selected read permission", () => {
    const scope = "https://www.googleapis.com/auth/";
    expect(hasCalendarConsent(`${scope}calendar.freebusy`, "busy")).toBe(true);
    expect(hasCalendarConsent(`${scope}calendar.freebusy`, "titles")).toBe(false);
    expect(hasCalendarConsent(`${scope}calendar.events.owned.readonly`, "titles")).toBe(false);
    expect(hasCalendarConsent(`${scope}calendar.events.owned.readonly ${scope}calendar.calendarlist.readonly`, "titles"))
      .toBe(true);
  });
});
