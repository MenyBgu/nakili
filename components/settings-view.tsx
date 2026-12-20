"use client";

import { Check, Copy, Download, Home, KeyRound, LogOut, Pencil, Share2, ShieldCheck, ShieldOff, Smartphone, Trash2, UserPlus, Users } from "lucide-react";
import { useState } from "react";
import type { HouseholdMember, NakiliStore } from "@/lib/types";
import { GoogleAccountSettings, type GoogleUser } from "@/components/google-account";
import { CalendarSettings } from "@/components/calendar-settings";
import { CalendarColorManagement } from "@/components/calendar-color-management";

function InlineEdit({
  label,
  value,
  onSave,
}: {
  label: string;
  value: string;
  onSave: (value: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value);
  if (!editing) {
    return (
      <button className="icon-button ghost" onClick={() => { setText(value); setEditing(true); }} aria-label={label}>
        <Pencil size={16} />
      </button>
    );
  }
  return (
    <form
      className="inline-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!text.trim()) return;
        onSave(text.trim());
        setEditing(false);
      }}
    >
      <input autoFocus aria-label={label} value={text} onChange={(event) => setText(event.target.value)} maxLength={80} />
      <button className="primary-button" type="submit">שמירה</button>
    </form>
  );
}

function CodeActions({ code, shareTitle, shareText, copyLabel }: {
  code: string;
  shareTitle: string;
  shareText: string;
  copyLabel: string;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <>
      <div className="code-box">
        <code>{code}</code>
      </div>
      <div className="button-row">
        {typeof navigator !== "undefined" && "share" in navigator && (
          <button
            className="primary-button"
            onClick={() => void navigator.share({ title: shareTitle, text: shareText }).catch(() => undefined)}
          >
            <Share2 size={16} /> שליחה
          </button>
        )}
        <button
          className="secondary-button"
          onClick={() => {
            void navigator.clipboard?.writeText(shareText);
            setCopied(true);
          }}
        >
          {copied ? <><Check size={16} /> הועתק</> : <><Copy size={16} /> {copyLabel}</>}
        </button>
      </div>
    </>
  );
}

function RecoveryCodeBlock({ recoveryCode, onCreate }: { recoveryCode: string | null; onCreate: () => void }) {
  return (
    <div className="code-block">
      <h3><KeyRound size={16} aria-hidden="true" /> קוד שחזור אישי</h3>
      {recoveryCode ? (
        <>
          <p className="muted small">
            שמרו אותו במקום בטוח. בטלפון חדש בוחרים „יש לי קוד” ומדביקים אותו. הקוד לא פג.
          </p>
          <CodeActions
            code={recoveryCode}
            shareTitle="קוד שחזור לארגני-לי"
            shareText={recoveryCode}
            copyLabel="העתקת קוד"
          />
          <button className="text-button" onClick={onCreate}>יצירת קוד חדש (הקודם יפסיק לעבוד)</button>
        </>
      ) : (
        <>
          <p className="muted small">קוד אישי שמחזיר אתכם לבית, גם אם הטלפון שכח את ההתחברות.</p>
          <button className="secondary-button" onClick={onCreate}>
            <KeyRound size={16} /> יצירת קוד שחזור
          </button>
        </>
      )}
    </div>
  );
}

function DevicePairingBlock({ code, onCreate }: { code: string | null; onCreate: () => void }) {
  return (
    <div className="code-block">
      <h3><Smartphone size={16} aria-hidden="true" /> חיבור מכשיר נוסף</h3>
      {code ? (
        <>
          <p className="muted small">הקוד חד־פעמי ותקף ל־10 דקות. במכשיר החדש בוחרים „יש לי קוד” ומדביקים אותו.</p>
          <CodeActions code={code} shareTitle="חיבור מכשיר לארגני-לי" shareText={code} copyLabel="העתקת קוד" />
          <button className="text-button" onClick={onCreate}>יצירת קוד חדש</button>
        </>
      ) : (
        <>
          <p className="muted small">אותו משתמש גם במחשב או בטאבלט, בלי להפוך לבן בית חדש.</p>
          <button className="secondary-button" onClick={onCreate}>
            <Smartphone size={16} /> יצירת קוד חיבור
          </button>
        </>
      )}
    </div>
  );
}

function memberLabel(member: HouseholdMember, creatorUserId: string) {
  if (member.role === "owner") return member.userId === creatorUserId ? "מנהל/ת · יצר/ה את הבית" : "מנהל/ת";
  return member.userId ? "מחובר/ת ממכשיר" : "בלי מכשיר · אפשר לשייך משימות";
}

export function SettingsView({
  store,
  isDemo,
  remote,
  googleSignIn,
  googleAccount,
  calendarEnabled,
  devicePairingCode,
  recoveryCode,
  onCreateRecovery,
  onCreateInvite,
  onCreateDevicePairing,
  onRenameHousehold,
  onRenameMe,
  onWeekStart,
  onAddMember,
  onRemoveMember,
  onSetManager,
  onExport,
  onSignOut,
}: {
  store: NakiliStore;
  isDemo: boolean;
  remote: boolean;
  googleSignIn: boolean;
  googleAccount: GoogleUser | null | undefined;
  calendarEnabled: boolean;
  devicePairingCode: string | null;
  recoveryCode: string | null;
  onCreateRecovery: () => void;
  onCreateInvite: () => void;
  onCreateDevicePairing: () => void;
  onRenameHousehold: (name: string) => void;
  onRenameMe: (nickname: string) => void;
  onWeekStart: (weekStart: 0 | 1) => void;
  onAddMember: (nickname: string) => void;
  onRemoveMember: (member: HouseholdMember) => void;
  onSetManager: (member: HouseholdMember, manager: boolean) => void;
  onExport: (format: "json" | "csv") => void;
  onSignOut: () => void;
}) {
  const me = store.members.find((member) => member.id === store.currentMemberId);
  const isOwner = me?.role === "owner";
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [calendarColorVersion, setCalendarColorVersion] = useState(0);
  const refreshCalendarColors = () => setCalendarColorVersion((version) => version + 1);
  const code = store.household.accessCode;
  const shareText = code
    ? `מצטרפים לבית "${store.household.name}" בארגני-לי: פותחים את ${typeof window !== "undefined" ? window.location.origin : ""}, ${googleSignIn ? 'נכנסים עם Google, בוחרים "הצטרפות לבית קיים"' : 'בוחרים "יש לי קוד"'} ומדביקים: ${code}`
    : "";
  const personalCodes = (
    <>
      <RecoveryCodeBlock recoveryCode={recoveryCode} onCreate={onCreateRecovery} />
      <DevicePairingBlock code={devicePairingCode} onCreate={onCreateDevicePairing} />
      <p className="muted small">טיפ לאייפון: הוסיפו את ארגני-לי למסך הבית (שיתוף ← „הוספה למסך הבית”), כך ההתחברות נשמרת טוב יותר.</p>
    </>
  );

  return (
    <div className="settings">
      <h1>הגדרות</h1>

      {remote && googleSignIn && <GoogleAccountSettings account={googleAccount} fallback={personalCodes} />}
      {remote && calendarEnabled && (
        <CalendarSettings key={store.currentMemberId} householdId={store.household.id}
          colorVersion={calendarColorVersion} onColorsChanged={refreshCalendarColors} />
      )}
      {remote && calendarEnabled && isOwner && (
        <CalendarColorManagement key={store.household.id} householdId={store.household.id}
          members={store.members} currentMemberId={store.currentMemberId}
          version={calendarColorVersion} onSaved={refreshCalendarColors} />
      )}

      <section className="card settings-card">
        <h2><Home size={18} /> הבית</h2>
        <div className="setting-row">
          <span className="setting-text">
            <small>שם הבית</small>
            <strong>{store.household.name}</strong>
          </span>
          {isOwner && !isDemo && (
            <InlineEdit label="שינוי שם הבית" value={store.household.name} onSave={onRenameHousehold} />
          )}
        </div>
        <div className="setting-row column">
          <span className="setting-text"><small>השבוע מתחיל ביום</small></span>
          <div className="segmented">
            {([0, 1] as const).map((value) => (
              <button
                key={value}
                className={store.household.weekStart === value ? "selected" : ""}
                onClick={() => onWeekStart(value)}
                disabled={!isOwner}
                aria-pressed={store.household.weekStart === value}
              >
                {value === 0 ? "ראשון" : "שני"}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="card settings-card">
        <h2><Users size={18} /> בני הבית</h2>
        <ul className="member-list">
          {store.members.map((member) => (
            <li key={member.id}>
              <span className="avatar" aria-hidden="true">{member.nickname.slice(0, 1)}</span>
              <span className="member-name">
                <strong>{member.nickname}{member.id === me?.id && <em> (אני)</em>}</strong>
                <small>{memberLabel(member, store.household.ownerId)}</small>
              </span>
              {member.id === me?.id && (
                <InlineEdit label="שינוי הכינוי שלי" value={member.nickname} onSave={onRenameMe} />
              )}
              {isOwner && remote && !isDemo && member.id !== me?.id && member.userId &&
                member.userId !== store.household.ownerId && (
                <button
                  className="icon-button ghost"
                  onClick={() => onSetManager(member, member.role !== "owner")}
                  aria-label={member.role === "owner" ? `ביטול ניהול של ${member.nickname}` : `מינוי ${member.nickname} למנהל/ת`}
                  title={member.role === "owner" ? "ביטול ניהול" : "מינוי למנהל/ת"}
                >
                  {member.role === "owner" ? <ShieldOff size={16} /> : <ShieldCheck size={16} />}
                </button>
              )}
              {isOwner && member.id !== me?.id && member.role !== "owner" && (
                <button
                  className="icon-button ghost"
                  onClick={() => onRemoveMember(member)}
                  aria-label={`הסרת ${member.nickname}`}
                >
                  <Trash2 size={16} />
                </button>
              )}
            </li>
          ))}
        </ul>
        {adding ? (
          <form
            className="inline-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (!newName.trim()) return;
              onAddMember(newName.trim());
              setNewName("");
              setAdding(false);
            }}
          >
            <input
              autoFocus
              aria-label="שם בן/בת הבית"
              placeholder="שם, למשל: נועה"
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              maxLength={40}
            />
            <button className="primary-button" type="submit">הוספה</button>
          </form>
        ) : (
          <button className="secondary-button" onClick={() => setAdding(true)}>
            <UserPlus size={17} /> הוספת בן/בת בית
          </button>
        )}
        <p className="muted small">
          {remote
            ? "מי שנוסף כאן יכול לקבל משימות. כדי שיסמן מהטלפון שלו — שלחו לו הזמנה, ובכניסה יבחר את אותו שם."
            : "מי שנוסף כאן יכול לקבל משימות."}
        </p>
      </section>

      {remote && !googleSignIn && (
        <section className="card settings-card">
          <h2><KeyRound size={18} /> חזרה לבית</h2>
          {personalCodes}
        </section>
      )}

      {remote && (
        <section className="card settings-card">
          <h2><Share2 size={18} /> הזמנת בני בית</h2>
          {code ? (
            <>
              <p className="muted small">
                {googleSignIn
                  ? "שולחים לבני הבית. הם נכנסים עם Google, בוחרים „הצטרפות לבית קיים” ומדביקים את הקוד."
                  : "שולחים לבני הבית. הם בוחרים „יש לי קוד” ומדביקים אותו."}
              </p>
              <CodeActions code={code} shareTitle="ארגני-לי" shareText={shareText} copyLabel="העתקת הזמנה" />
              <button className="text-button" onClick={onCreateInvite}>יצירת קוד חדש במקום הזה</button>
            </>
          ) : (
            <>
              <p className="muted">
                מטעמי פרטיות הקוד לא נשמר בגלוי. צרו קוד הזמנה חדש — טלפונים שכבר מחוברים ימשיכו לעבוד כרגיל.
              </p>
              <button className="primary-button" onClick={onCreateInvite} disabled={isDemo}>
                <Share2 size={16} /> יצירת קוד הזמנה
              </button>
            </>
          )}
        </section>
      )}

      <section className="card settings-card">
        <h2><Download size={18} /> גיבוי</h2>
        <div className="button-row">
          <button className="secondary-button" onClick={() => onExport("json")}>קובץ גיבוי</button>
          <button className="secondary-button" onClick={() => onExport("csv")}>השבוע לאקסל</button>
        </div>
      </section>

      <button className="secondary-button large sign-out" onClick={onSignOut}>
        <LogOut size={17} /> {isDemo ? "יציאה מהדוגמה" : "יציאה במכשיר הזה"}
      </button>
    </div>
  );
}
