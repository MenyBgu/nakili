"use client";

import { Palette } from "lucide-react";
import { useEffect, useState } from "react";
import { calendarColor, calendarColorLabels, type CalendarColor } from "@/lib/calendar-colors";
import type { HouseholdMember } from "@/lib/types";
import { forgetCalendarCache } from "@/components/household-calendar";

type Assignment = { memberId: string; color: CalendarColor | null };

export function CalendarColorManagement({ householdId, members, currentMemberId, version, onSaved }: {
  householdId: string;
  members: HouseholdMember[];
  currentMemberId?: string;
  version: number;
  onSaved: () => void;
}) {
  const [assignments, setAssignments] = useState<Assignment[] | null>(null);
  const [draft, setDraft] = useState<Assignment | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [message, setMessage] = useState("");
  const path = `/api/calendar/colors?household=${encodeURIComponent(householdId)}`;

  useEffect(() => {
    const controller = new AbortController();
    void fetch(path, { signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error();
      const { colors } = await response.json() as { colors: Assignment[] };
      if (!controller.signal.aborted) {
        setAssignments(colors);
        setFailed(false);
      }
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [path, version, attempt]);

  async function save(change: Assignment) {
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch("/api/calendar/colors", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ householdId, ...change }),
      });
      if (response.status === 409) {
        const { error } = await response.json() as { error: string };
        setDraft(null);
        setAttempt((value) => value + 1);
        setMessage(error);
        return;
      }
      if (!response.ok) throw new Error();
      setAssignments((current) => current?.map((row) => row.memberId === change.memberId ? change : row) ?? null);
      setDraft(null);
      forgetCalendarCache();
      onSaved();
      setMessage("צבע היומן עודכן.");
    } catch {
      setMessage("לא הצלחנו לשמור את הצבע. נסו שוב.");
    } finally {
      setSaving(false);
    }
  }

  const managed = members.flatMap((member) => {
    const row = assignments?.find(({ memberId }) => memberId === member.id);
    return row && member.id !== currentMemberId ? [{ ...row, nickname: member.nickname }] : [];
  });
  return (
    <section className="card settings-card calendar-color-management">
      <h2><Palette size={18} aria-hidden="true" /> צבעי היומנים של בני הבית</h2>
      {failed ? (
        <button type="button" className="text-button" onClick={() => setAttempt((value) => value + 1)}>לא הצלחנו לטעון צבעים · ניסיון נוסף</button>
      ) : !assignments ? (
        <p className="muted" role="status">טוענים צבעים…</p>
      ) : !managed.length ? (
        <p className="muted">כאן יופיעו בני הבית האחרים שחיברו יומן.</p>
      ) : (
        <>
          <p className="muted small">אפשר לשנות או לשחרר צבע של יומן מחובר. הרשאות השיתוף לא משתנות.</p>
          {managed.map(({ memberId, nickname, color }) => {
            const value = draft?.memberId === memberId ? draft.color : color;
            return (
              <div className="calendar-color-management-row" key={memberId}>
                <label>
                  צבע היומן של {nickname}
                  <select value={value ?? ""} disabled={saving} data-calendar-color={value ?? undefined}
                    onChange={(event) => {
                      const choice = calendarColor.safeParse(event.target.value);
                      setDraft({ memberId, color: choice.success ? choice.data : null });
                    }}>
                    <option value="">ללא צבע</option>
                    {calendarColor.options.map((option) => {
                      const taken = assignments.some((row) => row.memberId !== memberId && row.color === option);
                      return <option value={option} disabled={taken} key={option}>{calendarColorLabels[option]}{taken && " · תפוס"}</option>;
                    })}
                  </select>
                </label>
                <button type="button" className="secondary-button" disabled={saving || value === color}
                  onClick={() => void save({ memberId, color: value })}>שמירה</button>
              </div>
            );
          })}
        </>
      )}
      {message && <p className="small" role="status">{message}</p>}
    </section>
  );
}
