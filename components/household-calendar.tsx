"use client";

import { CalendarDays } from "lucide-react";
import { useEffect, useState } from "react";
import { addCalendarDays, calendarBoundary, calendarDayEvents, type CalendarEvent } from "@/lib/calendar";
import type { HouseholdMember } from "@/lib/types";

type Snapshot = { key: string; events: CalendarEvent[]; incomplete: boolean };
const REFRESH_MS = 120_000;

export function HouseholdCalendar({ householdId, memberId, weekStart, day, timezone, members }: {
  householdId: string;
  memberId?: string;
  weekStart: string;
  day: string;
  timezone: string;
  members: HouseholdMember[];
}) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const key = `${householdId}:${memberId}:${weekStart}`;
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ household: householdId, start: weekStart });
    let active = false;
    let last = 0;
    async function refresh() {
      if (active || controller.signal.aborted || document.visibilityState !== "visible" || Date.now() - last < 15_000) return;
      active = true;
      last = Date.now();
      try {
        const response = await fetch(`/api/calendar/week?${query}`, { signal: controller.signal });
        if (!response.ok) throw new Error();
        const data = await response.json() as { events: CalendarEvent[]; incomplete: boolean };
        if (!controller.signal.aborted) setSnapshot({ key, ...data });
      } catch {
        if (!controller.signal.aborted) setSnapshot({ key, events: [], incomplete: true });
      } finally {
        active = false;
      }
    }

    void refresh();
    const timer = window.setInterval(() => void refresh(), REFRESH_MS);
    const resume = () => { void refresh(); };
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [householdId, key, weekStart]);

  if (!snapshot || snapshot.key !== key) return null;
  const names = new Map(members.map(({ id, nickname }) => [id, nickname]));
  const events = snapshot.events.length
    ? calendarDayEvents(snapshot.events, day, timezone).filter(({ memberId }) => names.has(memberId))
    : [];
  if (!events.length && !snapshot.incomplete) return null;

  const formatter = new Intl.DateTimeFormat("he-IL", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const dayStart = events.length ? calendarBoundary(day, timezone).getTime() : 0;
  const dayEnd = events.length ? calendarBoundary(addCalendarDays(day, 1), timezone).getTime() : 0;
  return (
    <section className="calendar-agenda" aria-label="מהיומנים של בני הבית">
      <h3><CalendarDays size={17} aria-hidden="true" /> מהיומנים של בני הבית</h3>
      {events.length > 0 && (
        <ul>
          {events.map(({ memberId, start, end, allDay, title }, index) => {
            const startMs = Date.parse(start);
            const endMs = Date.parse(end);
            const time = allDay || (startMs <= dayStart && endMs >= dayEnd) ? "כל היום"
              : startMs < dayStart ? `עד ${formatter.format(endMs)}`
              : endMs >= dayEnd ? `מ־${formatter.format(startMs)}`
              : `${formatter.format(startMs)}–${formatter.format(endMs)}`;
            return (
              <li key={`${memberId}:${start}:${index}`}>
                <bdi className="calendar-time">{time}</bdi>
                <span><strong>{title || "תפוס"}</strong><small>מהיומן של {names.get(memberId)}</small></span>
              </li>
            );
          })}
        </ul>
      )}
      {snapshot.incomplete && <p className="muted small" role="status">לא הצלחנו לטעון את כל היומנים כרגע.</p>}
    </section>
  );
}
