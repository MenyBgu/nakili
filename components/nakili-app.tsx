"use client";

import { ArrowRight, BarChart3, KeyRound, Settings, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { AccessForm, CodeReveal, GoogleWelcome, Landing, isPersonalCode, type AccessValues } from "@/components/access-screens";
import type { GoogleUser } from "@/components/google-account";
import { forgetCalendarCache } from "@/components/household-calendar";
import { ChoreSheet } from "@/components/chore-sheet";
import { NakiliLogo } from "@/components/nakili-logo";
import { SettingsView } from "@/components/settings-view";
import { StatsView } from "@/components/stats-view";
import { WeekView } from "@/components/week-view";
import { demoStore } from "@/lib/demo-data";
import { choresForDate, completionFor, defaultDayForWeek, localDate, shiftWeek, weekDays } from "@/lib/date";
import {
  STORAGE_KEY,
  clone,
  createLocalAccessCode,
  createLocalStore,
  downloadFile,
  fetchRemoteStore,
  forgetCode,
  isMissingColumn,
  newId,
  normalizeStore,
  recallCode,
  recallRecovery,
  rememberCode,
  rememberRecovery,
  type ChoreDraft,
} from "@/lib/store";
import { reorderChores } from "@/lib/order";
import { normalizeShoppingItems } from "@/lib/shopping";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { Chore, CompletionStatus, HouseholdMember, NakiliStore } from "@/lib/types";

const SYNC_INTERVAL_MS = 12000;

function sameStore(a: NakiliStore, b: NakiliStore) {
  const stable = (value: NakiliStore) =>
    JSON.stringify({
      ...value,
      completions: [...value.completions].sort((x, y) => x.id.localeCompare(y.id)),
    });
  return stable(a) === stable(b);
}

type Screen = "week" | "settings" | "stats";
type AccessMode = "landing" | "create" | "code";
type SheetState = { chore: Chore | null; date: string } | null;

function exportNote(chore: Chore) {
  if (chore.category !== "shopping") return chore.description;
  return normalizeShoppingItems(chore.shoppingItems, chore.description)
    .map((item, index) => `${index + 1}. ${item.checked ? "[✓] " : ""}${item.text}`)
    .join("; ");
}

export function NakiliApp({ supabaseConfigured, googleSignIn, calendarEnabled }: {
  supabaseConfigured: boolean;
  googleSignIn: boolean;
  calendarEnabled: boolean;
}) {
  const [hydrated, setHydrated] = useState(false);
  const [store, setStore] = useState<NakiliStore | null>(null);
  const [isDemo, setIsDemo] = useState(false);
  const [accessMode, setAccessMode] = useState<AccessMode>("landing");
  const [screen, setScreen] = useState<Screen>("week");
  const [weekDate, setWeekDate] = useState(() => new Date());
  const [selectedDate, setSelectedDate] = useState(() => localDate());
  const [sheet, setSheet] = useState<SheetState>(null);
  const [revealCode, setRevealCode] = useState<string | null>(null);
  const [devicePairingCode, setDevicePairingCode] = useState<string | null>(null);
  const [recoveryVersion, setRecoveryVersion] = useState(0);
  const [nudgeHidden, setNudgeHidden] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [notice, setNotice] = useState("");
  // undefined while unknown; null when this login is not a Google account.
  const [googleAccount, setGoogleAccount] = useState<GoogleUser | null | undefined>(undefined);
  // Background sync must never overwrite a change that is still being saved.
  const pendingWrites = useRef(0);
  const lastWriteAt = useRef(0);
  const missedSyncs = useRef(0);
  const syncInFlight = useRef(false);
  const supabase = useMemo(
    () => (supabaseConfigured ? createSupabaseBrowserClient() : null),
    [supabaseConfigured],
  );
  const remote = supabase && !isDemo ? supabase : null;
  const memberId = store?.currentMemberId;
  const recoveryCode = useMemo(
    () => (remote && memberId ? recallRecovery(memberId) : undefined),
    // recoveryVersion re-reads the saved code after a new one is created.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [remote, memberId, recoveryVersion],
  );

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast((current) => (current === message ? "" : current)), 2200);
  }, []);

  const commit = useCallback((next: NakiliStore | null, persist = !supabaseConfigured && !isDemo) => {
    setStore(next);
    if (!persist) return;
    if (next) localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    else localStorage.removeItem(STORAGE_KEY);
  }, [isDemo, supabaseConfigured]);

  const readGoogleAccount = useCallback(async (): Promise<GoogleUser | null | undefined> => {
    if (!supabase || !googleSignIn) return null;
    const { data, error } = await supabase.auth.getUser();
    if (error && error.name !== "AuthSessionMissingError") return undefined;
    const google = data.user?.identities?.find((identity) => identity.provider === "google");
    if (!data.user || !google) return null;
    const details = { ...google.identity_data, ...data.user.user_metadata } as Record<string, unknown>;
    const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
    return {
      name: text(details.full_name) || text(details.name),
      email: data.user.email ?? text(details.email),
    };
  }, [googleSignIn, supabase]);

  const reload = useCallback(async () => {
    if (!supabase) return null;
    const next = await fetchRemoteStore(supabase);
    if (next) next.household.accessCode = recallCode(next.household.id);
    setStore(next);
    return next;
  }, [supabase]);

  useEffect(() => {
    let cancelled = false;
    const restore = async () => {
      if (!supabaseConfigured) {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
          try {
            if (!cancelled) setStore(normalizeStore(JSON.parse(saved) as NakiliStore));
          } catch {
            localStorage.removeItem(STORAGE_KEY);
          }
        }
      } else {
        // A phone that just woke up may need a moment for the network; retry before giving up.
        let next: NakiliStore | null = null;
        for (let attempt = 0; attempt < 3 && !cancelled; attempt += 1) {
          try {
            next = await reload();
            break;
          } catch {
            if (attempt === 2) {
              if (!cancelled) setError("לא הצלחנו לטעון את הבית. בדקו את החיבור ונסו לרענן.");
            } else {
              await new Promise((resolve) => window.setTimeout(resolve, 1500));
            }
          }
        }
        const account = await readGoogleAccount().catch(() => undefined);
        if (!cancelled) setGoogleAccount(account);
        if (!cancelled) {
          const url = new URL(window.location.href);
          const outcome = url.searchParams.get("account");
          const calendar = url.searchParams.get("calendar");
          if (outcome || calendar) {
            url.searchParams.delete("account");
            url.searchParams.delete("calendar");
            window.history.replaceState(window.history.state, "", url);
          }
          if (next && (calendar || outcome === "linked" || outcome === "link-failed" || outcome === "linking-disabled" || outcome === "use-link")) {
            setScreen("settings");
          }
          if (outcome === "linked" && next) showToast("חשבון Google חובר. מעכשיו נכנסים איתו מכל מכשיר.");
          if (outcome === "signed-in" && next) showToast("ברוכים השבים!");
          if (outcome === "use-link" && next) showToast("כדי לשמור על הגישה לבית, חברו את Google כאן בהגדרות.");
          if (outcome === "failed" || outcome === "link-failed" || outcome === "linking-disabled") {
            const message = outcome === "linking-disabled"
              ? "קישור חשבונות עדיין כבוי בהגדרות השרת. אחרי שיופעל, אפשר לנסות שוב."
              : outcome === "link-failed"
                ? "קישור Google לא הושלם. אם החשבון כבר מקושר למשתמש אחר, נסו חשבון אחר."
                : "הכניסה עם Google לא הושלמה. נסו שוב או חזרו עם קוד.";
            if (next) setError(message);
            else setNotice(message);
          }
          if (calendar === "failed" || calendar === "color-taken") {
            const message = calendar === "color-taken"
              ? "צבע היומן נתפס בינתיים. בחרו צבע אחר ונסו להתחבר שוב."
              : "החיבור ליומן לא הושלם. נסו שוב אחרי שתוודאו שהרשאת הקריאה אושרה.";
            if (next) setError(message);
            else setNotice(message);
          }
          if (calendar === "connected" && next) showToast("היומן מחובר. רק שעות תפוסות משותפות.");
          if (calendar === "cancelled" && next) showToast("החיבור ליומן בוטל.");
        }
      }
      if (!cancelled) setHydrated(true);
    };
    void restore();
    return () => {
      cancelled = true;
    };
  }, [readGoogleAccount, reload, showToast, supabaseConfigured]);

  const hasStore = Boolean(store);
  useEffect(() => {
    if (!supabase || isDemo || !hasStore) return;
    let stopped = false;
    const sync = async () => {
      if (stopped || document.visibilityState !== "visible" || syncInFlight.current) return;
      if (pendingWrites.current > 0 || Date.now() - lastWriteAt.current < 2500) return;
      syncInFlight.current = true;
      try {
        const next = await fetchRemoteStore(supabase);
        if (stopped || pendingWrites.current > 0) return;
        if (!next) {
          // Only after two separate confirmations that this account has no house. Never sign out
          // here: the login is the way back in, and deleting it cannot be undone.
          missedSyncs.current += 1;
          if (missedSyncs.current >= 2 && navigator.onLine) {
            missedSyncs.current = 0;
            forgetCalendarCache();
            setStore(null);
            setScreen("week");
            setAccessMode("landing");
            setNotice(googleSignIn
              ? "אינכם מחוברים יותר לבית הזה. אפשר לחזור עם Google או עם קוד."
              : "אינכם מחוברים יותר לבית הזה. אפשר לחזור עם קוד שחזור אישי או קוד הזמנה.");
          }
          return;
        }
        missedSyncs.current = 0;
        next.household.accessCode = recallCode(next.household.id);
        setStore((current) => (current && sameStore(current, next) ? current : next));
      } catch {
        // Offline or a temporary error: keep what is on screen and try again later.
      } finally {
        syncInFlight.current = false;
      }
    };
    const timer = window.setInterval(() => void sync(), SYNC_INTERVAL_MS);
    const onVisible = () => void sync();
    window.addEventListener("focus", onVisible);
    window.addEventListener("online", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", onVisible);
      window.removeEventListener("online", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [supabase, isDemo, hasStore, googleSignIn]);

  const run = async (action: () => Promise<void>, fallbackMessage: string) => {
    pendingWrites.current += 1;
    try {
      await action();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : fallbackMessage);
      if (remote) await reload().catch(() => undefined);
    } finally {
      pendingWrites.current -= 1;
      lastWriteAt.current = Date.now();
    }
  };

  const handleAccess = async (values: AccessValues) => {
    setLoading(true);
    setError("");
    const nickname = values.nickname.trim();
    try {
      if (supabase) {
        const creating = accessMode === "create";
        const pairing = !creating && isPersonalCode(values.code);
        const response = await fetch(
          creating ? "/api/access/create" : pairing ? "/api/access/device/join" : "/api/access/join",
          {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            creating
              ? { householdName: values.name.trim(), nickname, includeExamples: values.includeExamples }
              : pairing
                ? { code: values.code.trim() }
              : { code: values.code.trim(), nickname },
          ),
          },
        );
        const result = (await response.json().catch(() => ({}))) as {
          error?: string;
          code?: string;
          session?: Session | null;
          household?: { id: string };
        };
        if (!response.ok || !result.household) throw new Error(result.error ?? "הפעולה נכשלה. נסו שוב.");
        if (result.session) await supabase.auth.setSession(result.session);
        const next = await fetchRemoteStore(supabase);
        if (!next) throw new Error("הבית נוצר אבל לא נטען. נסו לרענן את הדף.");
        const knownCode = !pairing ? (creating ? result.code : values.code.trim().toUpperCase()) : undefined;
        if (knownCode) {
          rememberCode(next.household.id, knownCode);
          next.household.accessCode = knownCode;
        }
        if (creating && result.code) setRevealCode(result.code);
        setStore(next);
      } else if (accessMode === "create") {
        const next = createLocalStore(values.name.trim(), nickname, values.includeExamples);
        commit(next, true);
        setRevealCode(next.household.accessCode ?? null);
      } else {
        if (isPersonalCode(values.code) || values.code.trim().toUpperCase() !== demoStore.household.accessCode) {
          throw new Error("במצב מקומי אפשר להצטרף רק לבית הדוגמה.");
        }
        const next = clone(demoStore);
        next.members[0].nickname = nickname;
        next.currentMemberId = next.members[0].id;
        commit(next, true);
      }
      setIsDemo(false);
      setAccessMode("landing");
      setScreen("week");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "משהו השתבש. נסו שוב.");
    } finally {
      setLoading(false);
    }
  };

  const saveChore = async (draft: ChoreDraft) => {
    if (!store || !sheet) return;
    const existing = sheet.chore;
    const recurring = draft.frequency !== "one_off";
    const fields = {
      title: draft.title.trim(),
      description: draft.description.trim(),
      category: draft.category,
      icon: draft.icon,
      color: draft.color,
      assignedMemberId: draft.assignedMemberId || null,
      shoppingItems: draft.category === "shopping" ? draft.shoppingItems : [],
      frequency: draft.frequency,
      weekdays: draft.frequency === "weekly" || draft.frequency === "biweekly" ? draft.weekdays : [],
      oneOffDate: recurring ? null : draft.oneOffDate,
      startDate: recurring ? draft.startDate || null : null,
      endDate: recurring ? draft.endDate || null : null,
    };
    setLoading(true);
    await run(async () => {
      if (remote) {
        const legacyRow = {
          title: fields.title,
          description: fields.description,
          category: fields.category,
          icon: fields.icon,
          color: fields.color,
          assigned_member_id: fields.assignedMemberId,
        };
        const row = { ...legacyRow, shopping_items: fields.shoppingItems };
        const write = (values: Partial<typeof row>) =>
          existing
            ? remote.from("chores").update(values).eq("id", existing.id).select("id").single()
            : remote
                .from("chores")
                .insert({ ...values, household_id: store.household.id, sort_order: store.chores.length + 1 })
                .select("id")
                .single();
        let saved = await write(row);
        // Before migration 0009 the list is still saved as text; only the checkmarks are not kept.
        if (isMissingColumn(saved.error)) saved = await write(legacyRow);
        if (saved.error || !saved.data) throw new Error("שמירת המשימה נכשלה");
        const schedule = await remote.from("chore_schedules").upsert(
          {
            chore_id: saved.data.id,
            frequency: fields.frequency,
            weekdays: fields.weekdays,
            one_off_date: fields.oneOffDate,
            start_date: fields.startDate,
            end_date: fields.endDate,
          },
          { onConflict: "chore_id" },
        );
        if (schedule.error) {
          if (!existing) await remote.from("chores").delete().eq("id", saved.data.id);
          throw new Error("שמירת הימים של המשימה נכשלה");
        }
        await reload();
      } else {
        const chore: Chore = {
          ...fields,
          id: existing?.id ?? newId(),
          householdId: store.household.id,
          active: true,
          sortOrder: existing?.sortOrder ?? store.chores.length + 1,
        };
        commit({
          ...store,
          chores: existing
            ? store.chores.map((item) => (item.id === existing.id ? chore : item))
            : [...store.chores, chore],
        });
      }
      setSheet(null);
      showToast(existing ? "המשימה עודכנה" : "המשימה נוספה");
    }, "שמירת המשימה נכשלה");
    setLoading(false);
  };

  const deleteChore = async (chore: Chore) => {
    if (!store || !chore || !window.confirm(`למחוק את "${chore.title}"?`)) return;
    setLoading(true);
    await run(async () => {
      if (remote) {
        const result = await remote.from("chores").delete().eq("id", chore.id);
        if (result.error) throw new Error("מחיקת המשימה נכשלה");
        await reload();
      } else {
        commit({
          ...store,
          chores: store.chores.filter((item) => item.id !== chore.id),
          completions: store.completions.filter((item) => item.choreId !== chore.id),
        });
      }
      setSheet((current) => current?.chore?.id === chore.id ? null : current);
      showToast("המשימה נמחקה");
    }, "מחיקת המשימה נכשלה");
    setLoading(false);
  };

  const setStatus = async (chore: Chore, date: string, status: CompletionStatus | null) => {
    if (!store) return;
    const existing = completionFor(store.completions, chore.id, date);
    const others = store.completions.filter((item) => item !== existing);
    const memberId = store.currentMemberId ?? null;
    commit({
      ...store,
      completions: status
        ? [...others, {
            id: existing?.id ?? newId(),
            choreId: chore.id,
            occurrenceDate: date,
            status,
            completedBy: memberId,
            completedAt: new Date().toISOString(),
          }]
        : others,
    });
    if (!remote) return;
    await run(async () => {
      const result = status
        ? await remote.from("chore_completions").upsert(
            {
              household_id: store.household.id,
              chore_id: chore.id,
              occurrence_date: date,
              status,
              completed_by: memberId,
              completed_at: new Date().toISOString(),
            },
            { onConflict: "chore_id,occurrence_date" },
          )
        : await remote.from("chore_completions").delete().eq("chore_id", chore.id).eq("occurrence_date", date);
      if (result.error) throw new Error("העדכון לא נשמר. נסו שוב.");
    }, "העדכון לא נשמר");
  };

  /** Drag or keyboard reorder of one day's tasks: a higher task has a higher priority. */
  const reorderDay = async (dayIdsInOrder: string[]) => {
    if (!store) return;
    const changed = reorderChores(store.chores, dayIdsInOrder);
    if (!changed.length) return;
    commit({
      ...store,
      chores: store.chores.map((chore) => changed.find((item) => item.id === chore.id) ?? chore),
    });
    if (!remote) return;
    await run(async () => {
      const results = await Promise.all(
        changed.map((chore) => remote.from("chores").update({ sort_order: chore.sortOrder }).eq("id", chore.id)),
      );
      if (results.some((result) => result.error)) throw new Error("שינוי הסדר לא נשמר. נסו שוב.");
    }, "שינוי הסדר לא נשמר");
  };

  const toggleDone = (chore: Chore, date: string) => {
    if (!store) return;
    const current = completionFor(store.completions, chore.id, date)?.status;
    void setStatus(chore, date, current === "completed" ? null : "completed");
  };

  const toggleSkip = (chore: Chore, date: string) => {
    if (!store) return;
    const current = completionFor(store.completions, chore.id, date)?.status;
    void setStatus(chore, date, current === "skipped" ? null : "skipped");
  };

  const toggleShoppingItem = async (chore: Chore, index: number) => {
    if (!store) return;
    const items = normalizeShoppingItems(chore.shoppingItems, chore.description);
    if (!items[index]) return;
    const nextItems = items.map((item, itemIndex) =>
      itemIndex === index ? { ...item, checked: !item.checked } : item,
    );
    commit({
      ...store,
      chores: store.chores.map((item) =>
        item.id === chore.id ? { ...item, shoppingItems: nextItems } : item,
      ),
    });
    if (!remote) return;
    await run(async () => {
      const result = await remote
        .from("chores")
        .update({ shopping_items: nextItems })
        .eq("id", chore.id);
      if (result.error) {
        throw new Error(
          isMissingColumn(result.error)
            ? "כדי לשמור סימון מוצרים צריך להריץ את מיגרציה 0009 ב־Supabase."
            : "סימון המוצר לא נשמר. נסו שוב.",
        );
      }
    }, "סימון המוצר לא נשמר");
  };

  const createInvite = async () => {
    if (
      !store ||
      !window.confirm("ליצור קוד הזמנה חדש? הקוד הקודם יפסיק לעבוד, אבל טלפונים שכבר מחוברים ימשיכו כרגיל.")
    ) return;
    await run(async () => {
      if (!remote) {
        commit({ ...store, household: { ...store.household, accessCode: createLocalAccessCode() } });
      } else {
        const response = await fetch("/api/access/rotate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ householdId: store.household.id }),
        });
        const result = (await response.json().catch(() => ({}))) as { code?: string; error?: string };
        if (!response.ok || !result.code) throw new Error(result.error ?? "יצירת קוד חדש נכשלה");
        rememberCode(store.household.id, result.code);
        setStore({ ...store, household: { ...store.household, accessCode: result.code } });
      }
      showToast("נוצר קוד הזמנה");
    }, "יצירת קוד חדש נכשלה");
  };

  const createDevicePairing = async () => {
    if (!store || !remote) return;
    await run(async () => {
      const response = await fetch("/api/access/device/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ householdId: store.household.id }),
      });
      const result = (await response.json().catch(() => ({}))) as { code?: string; error?: string };
      if (!response.ok || !result.code) throw new Error(result.error ?? "יצירת קוד החיבור נכשלה");
      setDevicePairingCode(result.code);
      showToast("נוצר קוד חיבור למכשיר");
    }, "יצירת קוד החיבור נכשלה");
  };

  const createRecovery = async () => {
    if (!store || !remote || !store.currentMemberId) return;
    if (recoveryCode && !window.confirm("ליצור קוד שחזור חדש? הקוד הקודם יפסיק לעבוד.")) return;
    const currentMember = store.currentMemberId;
    await run(async () => {
      const response = await fetch("/api/access/recovery", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ householdId: store.household.id }),
      });
      const result = (await response.json().catch(() => ({}))) as { code?: string; error?: string };
      if (!response.ok || !result.code) throw new Error(result.error ?? "יצירת קוד השחזור נכשלה");
      rememberRecovery(currentMember, result.code);
      setRecoveryVersion((value) => value + 1);
      showToast("נוצר קוד שחזור. שמרו אותו במקום בטוח");
    }, "יצירת קוד השחזור נכשלה");
  };

  const callMembers = async (method: "POST" | "DELETE" | "PATCH", body: Record<string, string>) => {
    const response = await fetch("/api/members", {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const result = (await response.json().catch(() => ({}))) as { error?: string };
    if (!response.ok) throw new Error(result.error ?? "הפעולה נכשלה");
  };

  const addMember = async (nickname: string) => {
    if (!store) return;
    await run(async () => {
      if (remote) {
        await callMembers("POST", { householdId: store.household.id, nickname });
        await reload();
      } else {
        commit({
          ...store,
          members: [
            ...store.members,
            { id: newId(), userId: null, householdId: store.household.id, nickname, role: "member" },
          ],
        });
      }
      showToast(`${nickname} נוסף/ה לבית`);
    }, "ההוספה נכשלה");
  };

  const setManager = async (member: HouseholdMember, manager: boolean) => {
    if (!store) return;
    const question = manager
      ? `למנות את ${member.nickname} כמנהל/ת? מנהלים יכולים לשנות את שם הבית, להסיר בני בית ולמנות מנהלים.`
      : `להסיר את ${member.nickname} מניהול הבית? הוא/היא יישארו בבית כבני בית רגילים.`;
    if (!window.confirm(question)) return;
    await run(async () => {
      const role = manager ? "owner" : "member";
      await callMembers("PATCH", { householdId: store.household.id, memberId: member.id, role });
      await reload();
      showToast(manager ? `${member.nickname} מונה/תה למנהל/ת` : `${member.nickname} כבר לא מנהל/ת`);
    }, "העדכון נכשל");
  };

  const removeMember = async (member: HouseholdMember) => {
    if (!store || !window.confirm(`להסיר את ${member.nickname} מהבית? משימות שלו/ה יעברו ל"כולם".`)) return;
    await run(async () => {
      if (remote) {
        await callMembers("DELETE", { householdId: store.household.id, memberId: member.id });
        await reload();
      } else {
        commit({
          ...store,
          members: store.members.filter((item) => item.id !== member.id),
          chores: store.chores.map((chore) =>
            chore.assignedMemberId === member.id ? { ...chore, assignedMemberId: null } : chore,
          ),
        });
      }
      showToast(`${member.nickname} הוסר/ה`);
    }, "ההסרה נכשלה");
  };

  const renameHousehold = async (name: string) => {
    if (!store) return;
    commit({ ...store, household: { ...store.household, name } });
    if (!remote) return;
    await run(async () => {
      const result = await remote.from("households").update({ name }).eq("id", store.household.id);
      if (result.error) throw new Error("שינוי השם נכשל");
    }, "שינוי השם נכשל");
  };

  const rename = async (nickname: string) => {
    if (!store?.currentMemberId) return;
    const memberId = store.currentMemberId;
    commit({
      ...store,
      members: store.members.map((member) => (member.id === memberId ? { ...member, nickname } : member)),
    });
    if (!remote) return;
    await run(async () => {
      const result = await remote.from("household_members").update({ nickname }).eq("id", memberId).select("id");
      if (result.error || !result.data?.length) throw new Error("שינוי הכינוי נכשל");
    }, "שינוי הכינוי נכשל");
  };

  const changeWeekStart = async (weekStart: 0 | 1) => {
    if (!store) return;
    commit({ ...store, household: { ...store.household, weekStart } });
    if (!remote) return;
    await run(async () => {
      const result = await remote.from("households").update({ week_start: weekStart }).eq("id", store.household.id);
      if (result.error) throw new Error("השינוי לא נשמר");
    }, "השינוי לא נשמר");
  };

  const exportStore = (formatName: "json" | "csv") => {
    if (!store) return;
    if (formatName === "json") {
      const { household, members, chores, completions } = store;
      downloadFile(
        "argenili-backup.json",
        JSON.stringify({ household: { ...household, accessCode: undefined }, members, chores, completions }, null, 2),
        "application/json",
      );
      return;
    }
    const statusLabel = { completed: "בוצע", skipped: "דילוג" } as const;
    const rows = ["תאריך,משימה,סטטוס,הערה"];
    weekDays(weekDate, store.household).forEach((day) => {
      choresForDate(store.chores, day.date).forEach((chore) => {
        const status = completionFor(store.completions, chore.id, day.date)?.status;
        rows.push(
          [day.date, chore.title, status ? statusLabel[status] : "פתוח", exportNote(chore)]
            .map((value) => `"${value.replaceAll('"', '""')}"`)
            .join(","),
        );
      });
    });
    downloadFile("argenili-week.csv", `\uFEFF${rows.join("\n")}`, "text/csv;charset=utf-8");
  };

  const signOut = async () => {
    const message = isDemo
      ? null
      : supabase
        ? googleAccount
          ? "לצאת מהבית במכשיר הזה? אפשר לחזור בכל רגע עם „המשך עם Google”."
          : "לצאת מהבית במכשיר הזה? בלי חשבון Google, חוזרים רק עם קוד שחזור אישי או קוד הזמנה."
        : "לצאת? המשימות במצב המקומי יימחקו מהמכשיר הזה.";
    if (message && !window.confirm(message)) return;
    if (remote && store) {
      const { error } = await remote.auth.signOut({ scope: "local" });
      if (error) {
        setError("לא הצלחנו לצאת מהמכשיר. נסו שוב.");
        return;
      }
      forgetCode(store.household.id);
      forgetCalendarCache();
    }
    commit(null, !supabaseConfigured && !isDemo);
    if (!isDemo) setGoogleAccount(null);
    setIsDemo(false);
    setScreen("week");
    setAccessMode("landing");
    setError("");
  };

  const shift = (amount: number) => {
    const household = { weekStart: store?.household.weekStart ?? 0 } as const;
    // Back to this week: today. Any other week: that week's first day.
    const nextWeek = amount === 0 ? new Date() : shiftWeek(weekDate, amount);
    setWeekDate(nextWeek);
    setSelectedDate(defaultDayForWeek(nextWeek, household));
  };

  if (!hydrated) {
    return (
      <div className="loading">
        <NakiliLogo size={56} title="" />
        <span>טוענים...</span>
      </div>
    );
  }

  if (!store) {
    if (accessMode === "landing" && googleAccount && supabase) {
      return (
        <GoogleWelcome
          account={googleAccount}
          onSelect={(mode) => {
            setError("");
            setNotice("");
            setAccessMode(mode);
          }}
          onSignOut={() => void supabase.auth.signOut({ scope: "local" }).then(() => setGoogleAccount(null))}
        />
      );
    }
    if (accessMode === "landing") {
      return (
        <Landing
          notice={notice || error}
          googleSignIn={googleSignIn}
          onSelect={(mode) => {
            setError("");
            setNotice("");
            setAccessMode(mode);
          }}
          onDemo={() => {
            setIsDemo(true);
            setStore(clone(demoStore));
          }}
        />
      );
    }
    return (
      <AccessForm
        mode={accessMode}
        loading={loading}
        error={error}
        defaultNickname={googleAccount?.name.split(" ")[0] ?? ""}
        onBack={() => {
          setAccessMode("landing");
          setError("");
        }}
        onSubmit={(values) => void handleAccess(values)}
      />
    );
  }

  if (revealCode) {
    return (
      <CodeReveal
        code={revealCode}
        householdName={store.household.name}
        withGoogle={Boolean(googleAccount)}
        onContinue={() => setRevealCode(null)}
      />
    );
  }

  return (
    <main className="shell app">
      <header className="topbar">
        <div className="brand">
          <NakiliLogo size={40} title="" />
          <span>
            <strong>ארגני-לי</strong>
            <small>{isDemo ? "בית לדוגמה" : store.household.name}</small>
          </span>
        </div>
        {screen === "week" ? (
          <div className="topbar-actions">
            <button className="icon-button" onClick={() => setScreen("stats")} aria-label="סיכום">
              <BarChart3 size={20} />
            </button>
            <button className="icon-button" onClick={() => setScreen("settings")} aria-label="הגדרות">
              <Settings size={20} />
            </button>
          </div>
        ) : (
          <button className="secondary-button" onClick={() => setScreen("week")}>
            <ArrowRight size={17} /> לשבוע
          </button>
        )}
      </header>

      {isDemo && (
        <div className="notice demo-note">
          זה בית לדוגמה — שינויים לא נשמרים.
          <button
            className="text-button"
            onClick={() => {
              setIsDemo(false);
              setStore(null);
              setScreen("week");
              setAccessMode("create");
            }}
          >
            יצירת בית משלי
          </button>
        </div>
      )}

      {error && (
        <div className="notice error" role="alert">
          <span>{error}</span>
          <button className="icon-button ghost small" onClick={() => setError("")} aria-label="סגירת ההודעה">
            <X size={16} />
          </button>
        </div>
      )}

      {remote && !nudgeHidden && screen === "week" && (googleSignIn ? googleAccount === null : !recoveryCode) && (
        <div className="notice recovery-nudge">
          <KeyRound size={17} aria-hidden="true" />
          <span>
            {googleSignIn
              ? "חברו חשבון Google, כדי שתמיד תוכלו לחזור לבית מכל מכשיר — בלי קודים."
              : "שמרו קוד שחזור אישי, כדי שתמיד תוכלו לחזור לבית — גם אם הטלפון ישכח את ההתחברות."}
          </span>
          <button className="text-button" onClick={() => setScreen("settings")}>{googleSignIn ? "לחיבור" : "ליצירה"}</button>
          <button className="icon-button ghost small" onClick={() => setNudgeHidden(true)} aria-label="לא עכשיו">
            <X size={16} />
          </button>
        </div>
      )}

      {screen === "week" ? (
        <WeekView
          store={store}
          weekDate={weekDate}
          selectedDate={selectedDate}
          calendarEnabled={Boolean(remote && calendarEnabled)}
          onSelectDate={setSelectedDate}
          onShift={shift}
          onAdd={(date) => setSheet({ chore: null, date })}
          onEdit={(chore) => setSheet({ chore, date: selectedDate })}
          onDelete={(chore) => void deleteChore(chore)}
          onToggle={toggleDone}
          onSkip={toggleSkip}
          onReorder={(ids) => void reorderDay(ids)}
          onToggleShoppingItem={(chore, index) => void toggleShoppingItem(chore, index)}
        />
      ) : screen === "stats" ? (
        <StatsView store={store} />
      ) : (
        <SettingsView
          store={store}
          isDemo={isDemo}
          remote={Boolean(remote)}
          googleSignIn={googleSignIn}
          googleAccount={googleAccount}
          calendarEnabled={calendarEnabled}
          devicePairingCode={devicePairingCode}
          recoveryCode={recoveryCode ?? null}
          onCreateRecovery={() => void createRecovery()}
          onCreateInvite={() => void createInvite()}
          onCreateDevicePairing={() => void createDevicePairing()}
          onRenameHousehold={(name) => void renameHousehold(name)}
          onRenameMe={(nickname) => void rename(nickname)}
          onAddMember={(nickname) => void addMember(nickname)}
          onRemoveMember={(member) => void removeMember(member)}
          onSetManager={(member, manager) => void setManager(member, manager)}
          onWeekStart={(value) => void changeWeekStart(value)}
          onExport={exportStore}
          onSignOut={() => void signOut()}
        />
      )}

      {sheet && (
        <ChoreSheet
          key={sheet.chore?.id ?? `new-${sheet.date}`}
          chore={sheet.chore}
          date={sheet.date}
          timezone={store.household.timezone}
          members={store.members}
          saving={loading}
          onClose={() => setSheet(null)}
          onSave={(draft) => void saveChore(draft)}
          onDelete={sheet.chore ? () => void deleteChore(sheet.chore as Chore) : undefined}
        />
      )}

      {toast && <div className="toast" role="status">{toast}</div>}
    </main>
  );
}
