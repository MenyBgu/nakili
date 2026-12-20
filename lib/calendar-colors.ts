import { z } from "zod";
import type { CalendarEvent } from "@/lib/calendar";

export const calendarColor = z.enum(["red", "blue", "white"]);
export type CalendarColor = z.infer<typeof calendarColor>;
export const calendarColorLabels: Record<CalendarColor, string> = {
  red: "אדום",
  blue: "כחול",
  white: "לבן",
};

export function weeklyCalendarColorCounts(days: CalendarEvent[][]) {
  const counts: Record<CalendarColor, number> = { red: 0, blue: 0, white: 0 };
  // The day lists share references to the original week events. A multi-day
  // event gets a marker on each day, but counts once in the weekly summary.
  for (const { color } of new Set(days.flat())) {
    if (color) counts[color] += 1;
  }
  return calendarColor.options.flatMap((color) => counts[color] ? [{ color, count: counts[color] }] : []);
}
