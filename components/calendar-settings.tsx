"use client";

import { CalendarDays } from "lucide-react";
import { useEffect, useState } from "react";

type Status =
  | { status: "loading" | "error" | "unconnected" | "busy" | "titles" | "reconnect" }
  | { status: "choose"; revision: string; choices: { id: string; label: string }[] };

export function CalendarSettings({ householdId }: { householdId: string }) {
  const [connection, setConnection] = useState<Status>({ status: "loading" });
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState<"busy" | "titles">("busy");
  const [calendarId, setCalendarId] = useState("");
  const [message, setMessage] = useState("");
  const [attempt, setAttempt] = useState(0);
  const endpoint = `/api/calendar?household=${encodeURIComponent(householdId)}`;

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
  }, [endpoint, attempt]);

  async function change(method: "PATCH" | "DELETE") {
    if (method === "PATCH" && (connection.status !== "choose" || !calendarId)) return;
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch(endpoint, method === "DELETE" ? { method } : {
        method, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ householdId, calendarId, revision: connection.status === "choose" ? connection.revision : "" }),
      });
      if (!response.ok) throw new Error();
      setConnection({ status: method === "DELETE" ? "unconnected" : "titles" });
      setCalendarId("");
      setMessage(method === "DELETE" ? "היומן נותק והשיתוף עם בני הבית הופסק." : "היומן שנבחר משותף כעת עם בני הבית.");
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
          <button className="secondary-button" type="submit" disabled={saving}>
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
