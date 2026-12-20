"use client";

import { CalendarDays } from "lucide-react";
import { useEffect, useState } from "react";
import { addCalendarDays, calendarBoundary, calendarDayEvents, withoutRedundantBusyEvents, type CalendarEvent } from "@/lib/calendar";
import type { HouseholdMember } from "@/lib/types";

type Week = { events: CalendarEvent[]; incomplete: boolean; at: number };
type Snapshot = Week & { key: string };
const REFRESH_MS = 120_000;
const FRESH_MS = 30_000;
const CACHE_PREFIX = "argenili-calendar:";
const CACHE_WEEKS = 6;
const memory = new Map<string, Week>();

function readWeek(key: string): Week | null {
  const saved = memory.get(key);
  if (saved) return saved;
  try {
    const stored = JSON.parse(localStorage.getItem(CACHE_PREFIX + key) ?? "null") as Week | null;
    if (stored && Array.isArray(stored.events)) {
      memory.set(key, stored);
      return stored;
    }
  } catch {
    // A broken cache entry is simply refetched.
  }
  return null;
}

function writeWeek(key: string, week: Week) {
  memory.set(key, week);
  try {
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(week));
    const keys = Object.keys(localStorage).filter((item) => item.startsWith(CACHE_PREFIX));
    if (keys.length > CACHE_WEEKS) {
      keys
        .map((item) => ({ item, at: (JSON.parse(localStorage.getItem(item) ?? "{}") as Partial<Week>).at ?? 0 }))
        .sort((a, b) => a.at - b.at)
        .slice(0, keys.length - CACHE_WEEKS)
        .forEach(({ item }) => localStorage.removeItem(item));
    }
  } catch {
    // Storage full or blocked: the in-memory copy is enough.
  }
}

/** Calendar events are personal; they must not stay on a device after leaving the house. */
export function forgetCalendarCache() {
  memory.clear();
  try {
    Object.keys(localStorage)
      .filter((item) => item.startsWith(CACHE_PREFIX))
      .forEach((item) => localStorage.removeItem(item));
  } catch {
    // Nothing stored.
  }
}

async function fetchWeek(householdId: string, start: string, signal: AbortSignal): Promise<Week> {
  const query = new URLSearchParams({ household: householdId, start });
  const response = await fetch(`/api/calendar/week?${query}`, { signal });
  if (!response.ok) throw new Error();
  const data = await response.json() as { events: CalendarEvent[]; incomplete: boolean };
  return { events: data.events, incomplete: data.incomplete, at: Date.now() };
}

export type HouseholdCalendarWeek = { events: CalendarEvent[]; incomplete: boolean; loading: boolean };

/** Shows the last known week at once, then refreshes it and quietly prepares the weeks around it. */
export function useHouseholdCalendar({ enabled, householdId, memberId, weekStart }: {
  enabled: boolean;
  householdId: string;
  memberId?: string;
  weekStart: string;
}): HouseholdCalendarWeek {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const keyFor = (start: string) => `${householdId}:${memberId}:${start}`;
  const key = keyFor(weekStart);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let active = false;
    let last = 0;

    async function prefetch(start: string) {
      const cached = readWeek(keyFor(start));
      if (cached && Date.now() - cached.at < REFRESH_MS) return;
      try {
        writeWeek(keyFor(start), await fetchWeek(householdId, start, controller.signal));
      } catch {
        // Loaded again when the week is opened.
      }
    }

    async function refresh() {
      if (active || controller.signal.aborted || document.visibilityState !== "visible" || Date.now() - last < 15_000) return;
      active = true;
      last = Date.now();
      try {
        const week = await fetchWeek(householdId, weekStart, controller.signal);
        writeWeek(key, week);
        if (!controller.signal.aborted) setSnapshot({ key, ...week });
        void prefetch(addCalendarDays(weekStart, 7));
        void prefetch(addCalendarDays(weekStart, -7));
      } catch {
        if (!controller.signal.aborted) {
          setSnapshot({ key, ...(readWeek(key) ?? { events: [], at: 0 }), incomplete: true });
        }
      } finally {
        active = false;
      }
    }

    const cached = readWeek(key);
    if (cached && Date.now() - cached.at < FRESH_MS) last = Date.now();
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
    // keyFor only combines the values already listed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, householdId, key, weekStart]);

  if (!enabled) return { events: [], incomplete: false, loading: false };
  const current = snapshot?.key === key ? snapshot : readWeek(key);
  return current
    ? { events: current.events, incomplete: current.incomplete, loading: false }
    : { events: [], incomplete: false, loading: true };
}

export function dayCalendarEvents(week: HouseholdCalendarWeek, day: string, timezone: string, members: HouseholdMember[]) {
  if (!week.events.length) return [];
  const names = new Set(members.map(({ id }) => id));
  const shared = calendarDayEvents(week.events, day, timezone).filter(({ memberId }) => names.has(memberId));
  return withoutRedundantBusyEvents(shared);
}

export function HouseholdCalendar({ week, day, timezone, members }: {
  week: HouseholdCalendarWeek;
  day: string;
  timezone: string;
  members: HouseholdMember[];
}) {
  const events = dayCalendarEvents(week, day, timezone, members);
  if (!week.loading && !events.length && !week.incomplete) return null;
  const firstColor = events[0]?.color;
  const sharedColor = firstColor && events.every((event) => event.color === firstColor) ? firstColor : undefined;

  const names = new Map(members.map(({ id, nickname }) => [id, nickname]));
  const formatter = new Intl.DateTimeFormat("he-IL", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const dayStart = events.length ? calendarBoundary(day, timezone).getTime() : 0;
  const dayEnd = events.length ? calendarBoundary(addCalendarDays(day, 1), timezone).getTime() : 0;
  return (
    <section className="calendar-agenda" data-calendar-color={sharedColor} aria-label="ביומנים של בני הבית" aria-busy={week.loading}>
      <h3>
        <CalendarDays size={17} aria-hidden="true" /> ביומנים של בני הבית
        {events.length > 0 && <span className="calendar-count">{events.length}</span>}
      </h3>
      {week.loading ? (
        <p className="calendar-loading" role="status">טוענים את היומנים…</p>
      ) : events.length > 0 && (
        <ul>
          {events.map(({ memberId, start, end, allDay, title, color }, index) => {
            const startMs = Date.parse(start);
            const endMs = Date.parse(end);
            const time = allDay || (startMs <= dayStart && endMs >= dayEnd) ? "כל היום"
              : startMs < dayStart ? `עד ${formatter.format(endMs)}`
              : endMs >= dayEnd ? `מ־${formatter.format(startMs)}`
              : `${formatter.format(startMs)}–${formatter.format(endMs)}`;
            return (
              <li key={`${memberId}:${start}:${index}`} data-calendar-color={color ?? undefined}>
                <bdi className="calendar-time">{time}</bdi>
                <span><strong>{title || "תפוס"}</strong><small className="calendar-owner">
                  {color && <span className="calendar-color-dot" aria-hidden="true" />}
                  מהיומן של {names.get(memberId)}
                </small></span>
              </li>
            );
          })}
        </ul>
      )}
      {week.incomplete && <p className="muted small" role="status">לא הצלחנו לטעון את כל היומנים כרגע.</p>}
    </section>
  );
}
