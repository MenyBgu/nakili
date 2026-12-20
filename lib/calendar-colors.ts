import { z } from "zod";

export const calendarColor = z.enum(["red", "blue", "white"]);
export type CalendarColor = z.infer<typeof calendarColor>;
export const calendarColorLabels: Record<CalendarColor, string> = {
  red: "אדום",
  blue: "כחול",
  white: "לבן",
};
