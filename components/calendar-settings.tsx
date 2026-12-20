"use client";

import { CalendarDays } from "lucide-react";
import { useEffect, useState } from "react";
import { calendarColor, calendarColorLabels, type CalendarColor } from "@/lib/calendar-colors";
import { forgetCalendarCache } from "@/components/household-calendar";

type Status = (
  | { status: "loading" | "error" | "unconnected" | "busy" | "titles" | "reconnect" }
  | { status: "choose"; revision: string; choices: { id: string; label: string }[] }
) & { color?: CalendarColor | null; takenColors?: CalendarColor[] };

function ColorPicker({ value, taken, disabled, onChange }: {
  value: CalendarColor | null;
  taken: CalendarColor[];
  disabled: boolean;
  onChange: (color: CalendarColor) => void;
}) {
  return (
    <fieldset className="calendar-color-picker" disabled={disabled}>
      <legend>צבע היומן שלי</legend>
      <div className="calendar-color-options">
        {calendarColor.options.map((color) => (
          <label key={color} data-calendar-color={color}>
            <input type="radio" name="calendar-color" value={color} checked={value === color}
              disabled={taken.includes(color)} onChange={() => onChange(color)} />
            <span className="calendar-color-dot" aria-hidden="true" />
            <span>{calendarColorLabels[color]}{taken.includes(color) ? " · תפוס" : ""}</span>
          </label>
        ))}
      </div>
      {taken.length === calendarColor.options.length && (
        <p className="muted small">כל שלושת הצבעים בשימוש בבית. אפשר לבחור צבע כשאחד מהם יתפנה.</p>
      )}
    </fieldset>
  );
}

export function CalendarSettings({ householdId, colorVersion = 0, onColorsChanged }: {
  householdId: string;
  colorVersion?: number;
  onColorsChanged?: () => void;
}) {
  const [connection, setConnection] = useState<Status>({ status: "loading" });
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState<"busy" | "titles">("busy");
  const [calendarId, setCalendarId] = useState("");
  const [pickedColor, setPickedColor] = useState<CalendarColor | null>(null);
  const [message, setMessage] = useState("");
  const [attempt, setAttempt] = useState(0);
  const endpoint = `/api/calendar?household=${encodeURIComponent(householdId)}`;
  const taken = connection.takenColors ?? [];
  const color = pickedColor && !taken.includes(pickedColor) ? pickedColor : connection.color ?? null;
  const picker = <ColorPicker value={color} taken={taken} disabled={saving} onChange={setPickedColor} />;

  useEffect(() => {
    const controller = new AbortController();
    void fetch(endpoint, { signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error();
      const state = await response.json() as Status;
      if (!controller.signal.aborted) setConnection(state);
    }).catch(() => {
      if (!controller.signal.aborted) setConnection({ status: "error" });
    });
    return () => controller.abort();
  }, [endpoint, attempt, colorVersion]);

  async function change(method: "PATCH" | "DELETE" | "PUT") {
    if (method === "PATCH" && (connection.status !== "choose" || !calendarId)) return;
    if (method === "PUT" && (!color || color === connection.color)) return;
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch(endpoint, method === "DELETE" ? { method } : {
        method, headers: { "Content-Type": "application/json" },
        body: JSON.stringify(method === "PUT" ? { householdId, color } : {
          householdId, calendarId, revision: connection.status === "choose" ? connection.revision : "",
        }),
      });
      if (method === "PUT" && response.status === 409) {
        setPickedColor(null);
        setAttempt((value) => value + 1);
        setMessage("הצבע הזה כבר נתפס. בחרו צבע אחר.");
        return;
      }
      if (!response.ok) throw new Error();
      forgetCalendarCache();
      if (method === "PUT") {
        setConnection((current) => ({ ...current, color }));
        setPickedColor(null);
        setMessage("צבע היומן נשמר.");
      } else {
        setConnection(method === "DELETE"
          ? { status: "unconnected", takenColors: connection.takenColors }
          : { status: "titles", color: connection.color, takenColors: connection.takenColors });
        setCalendarId("");
        setPickedColor(null);
        setMessage(method === "DELETE" ? "היומן נותק והשיתוף עם בני הבית הופסק." : "היומן שנבחר משותף כעת עם בני הבית.");
      }
      if (method !== "PATCH") onColorsChanged?.();
    } catch {
      setMessage("לא הצלחנו לשמור את השינוי. נסו שוב.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="card settings-card calendar-settings">
      <h2><CalendarDays size={18} aria-hidden="true" /> היומן שלי</h2>
      {connection.status === "loading" && <p className="muted" role="status">בודקים את החיבור…</p>}
      {connection.status === "error" && (
        <div className="button-row">
          <p className="muted">לא הצלחנו לטעון את ההגדרה.</p>
          <button type="button" className="text-button" onClick={() => {
            setConnection({ status: "loading" });
            setAttempt(attempt + 1);
          }}>ניסיון נוסף</button>
        </div>
      )}
      {connection.status === "unconnected" && (
        <form action="/api/calendar/connect" method="post" onSubmit={() => setSaving(true)}>
          <input type="hidden" name="householdId" value={householdId} />
          {color && <input type="hidden" name="color" value={color} />}
          <p className="muted">אפשר להציג לבני הבית מידע מ־Google Calendar. מה תרצו לשתף?</p>
          <fieldset>
            <legend className="sr-only">בחירת מידע לשיתוף</legend>
            <label>
              <input type="radio" name="mode" value="busy" checked={mode === "busy"} onChange={() => setMode("busy")} />
              שעות תפוסות בלבד מהיומן הראשי
            </label>
            <label>
              <input type="radio" name="mode" value="titles" checked={mode === "titles"} onChange={() => setMode("titles")} />
              שעות ושמות אירועים מיומן שאבחר
            </label>
          </fieldset>
          {picker}
          <button className="secondary-button" type="submit" disabled={saving || !color}>
            {saving ? "מעבירים ל־Google…" : "חיבור Google Calendar"}
          </button>
        </form>
      )}
      {connection.status === "choose" && (
        <>
          <p className="muted">עדיין לא משותף שום יומן. בחרו יומן אחד שבבעלותכם. שמות של אירועים שסומנו כפרטיים לא יוצגו.</p>
          {connection.choices.length ? (
            <div className="calendar-choice">
              <label>
                יומן לשיתוף
                <select value={calendarId} onChange={(event) => setCalendarId(event.target.value)}>
                  <option value="">בחירת יומן…</option>
                  {connection.choices.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
                </select>
              </label>
              <button type="button" className="secondary-button" disabled={!calendarId || saving} onClick={() => void change("PATCH")}>
                שיתוף עם בני הבית
              </button>
            </div>
          ) : <p className="muted">לא נמצא יומן בבעלות החשבון שחובר.</p>}
        </>
      )}
      {connection.status === "busy" && <p className="muted">משותפות רק השעות התפוסות מהיומן הראשי, בלי שמות אירועים.</p>}
      {connection.status === "titles" && <p className="muted">משותפים שעות ושמות אירועים מהיומן שבחרתם. שמות של אירועים פרטיים מוסתרים.</p>}
      {["busy", "titles", "choose"].includes(connection.status) && (
        <>
          {picker}
          <button type="button" className="secondary-button" disabled={saving || !color || color === connection.color}
            onClick={() => void change("PUT")}>שמירת צבע</button>
        </>
      )}
      {connection.status === "reconnect" && <p className="muted">הגישה ליומן כבר לא זמינה. נתקו את החיבור וחברו אותו מחדש.</p>}
      {["busy", "titles", "choose", "reconnect", "error"].includes(connection.status) && (
        <button type="button" className="text-button" disabled={saving} onClick={() => void change("DELETE")}>
          ניתוק היומן
        </button>
      )}
      {message && <p className="small" role="status">{message}</p>}
    </section>
  );
}
