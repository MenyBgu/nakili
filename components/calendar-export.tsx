"use client";

import { CalendarPlus, Download, ExternalLink } from "lucide-react";
import { useState } from "react";
import { calendarFile, googleCalendarLink } from "@/lib/calendar";
import { downloadFile } from "@/lib/store";

export function CalendarExport({ id, title, date, timezone }: {
  id: string;
  title: string;
  date: string;
  timezone: string;
}) {
  const [time, setTime] = useState("");
  const event = { id, title, date, timezone, time };
  const google = googleCalendarLink(event);

  return (
    <details className="calendar-export">
      <summary><CalendarPlus size={18} aria-hidden="true" /> הוסף ליומן</summary>
      <div className="calendar-export-body">
        <p className="muted small">הוספה חד־פעמית ליום שמוצג. אפשר להשאיר את השעה ריקה לאירוע של יום שלם.</p>
        <label>
          שעת התחלה (רשות)
          <input type="time" value={time} onChange={(event) => setTime(event.target.value)} />
        </label>
        {time && !google && <p className="field-error" role="status">השעה הזו לא זמינה בתאריך שבחרתם. בחרו שעה אחרת.</p>}
        <div className="button-row">
          {google && (
            <a className="secondary-button" href={google} target="_blank" rel="noopener noreferrer">
              <ExternalLink size={16} aria-hidden="true" /> Google Calendar
            </a>
          )}
          <button type="button" className="secondary-button" disabled={!google} onClick={() => {
            const file = calendarFile(event);
            if (file) downloadFile("argenili-event.ics", file, "text/calendar;charset=utf-8");
          }}>
            <Download size={16} aria-hidden="true" /> Apple / Outlook
          </button>
        </div>
      </div>
    </details>
  );
}
