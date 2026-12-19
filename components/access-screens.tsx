"use client";

import { ArrowLeft, ArrowRight, CalendarDays, Check, Copy, Home, KeyRound, LogOut, Plus, ShieldCheck, Users } from "lucide-react";
import { useState, type CSSProperties } from "react";
import { NakiliLogo } from "@/components/nakili-logo";
import { GoogleAccountButton, type GoogleUser } from "@/components/google-account";

export type AccessValues = { name: string; nickname: string; code: string; includeExamples: boolean };
export type AccessFormMode = "create" | "code";

/** Personal recovery (NKR) and one-time device (NKM) codes return to an existing profile, so they need no name. */
export function isPersonalCode(code: string) {
  return /^NK[RM]-/i.test(code.trim());
}

const previewTasks = [
  { icon: "🧺", title: "מכונת כביסה", who: "דנה", done: true },
  { icon: "🛒", title: "קניות לשבת", who: "כולם", done: false },
  { icon: "🌿", title: "השקיית עציצים", who: "נועה", done: false },
];

function HeroPreview() {
  return (
    <div className="hero-preview" aria-hidden="true">
      <div className="preview-head">
        <span>
          <small>היום</small>
          <strong>יום חמישי</strong>
        </span>
        <span className="preview-progress" style={{ "--progress": "33%" } as CSSProperties}>1/3</span>
      </div>
      {previewTasks.map((task) => (
        <div className={`preview-row ${task.done ? "done" : ""}`} key={task.title}>
          <span className="preview-check">{task.done && <Check size={13} strokeWidth={3} />}</span>
          <span className="preview-title">{task.title}</span>
          <span className="preview-who">{task.who}</span>
          <span className="preview-icon">{task.icon}</span>
        </div>
      ))}
      <div className="preview-row preview-calendar">
        <CalendarDays size={16} />
        <span className="preview-title">18:00 · חוג של נועה</span>
        <span className="preview-who">מהיומן של נועה</span>
      </div>
    </div>
  );
}

export function Landing({
  onSelect,
  onDemo,
  googleSignIn,
  notice,
}: {
  onSelect: (mode: AccessFormMode) => void;
  onDemo: () => void;
  googleSignIn?: boolean;
  notice?: string;
}) {
  return (
    <main className="shell landing">
      <div className="landing-glow" aria-hidden="true" />
      <section className="hero" aria-labelledby="landing-title">
        {notice && <div className="notice" role="status">{notice}</div>}
        <div className="hero-brand">
          <NakiliLogo size={68} title="" />
          <strong>ארגני-לי</strong>
        </div>
        <h1 id="landing-title">הבית מסודר,<br /><span className="hero-accent">בלי לזכור הכול.</span></h1>
        <p className="hero-copy">
          קניות, ניקיון ותחזוקה במקום אחד. כל בני הבית רואים מה נשאר — ומסמנים כשסיימו.
        </p>
        <div className="landing-actions">
          {googleSignIn ? (
            <>
              <GoogleAccountButton mode="login" />
              <span className="divider"><span>או</span></span>
              <button className="secondary-button large" onClick={() => onSelect("code")}>
                <KeyRound size={18} /> יש לי קוד
              </button>
            </>
          ) : (
            <>
              <button className="primary-button large" onClick={() => onSelect("create")}>
                <Plus size={19} /> יצירת בית חדש
              </button>
              <button className="secondary-button large" onClick={() => onSelect("code")}>
                <KeyRound size={18} /> יש לי קוד
              </button>
            </>
          )}
          <div className="landing-links">
            {googleSignIn && (
              <>
                <button className="text-button" onClick={() => onSelect("create")}>בית חדש בלי חשבון</button>
                <span aria-hidden="true">·</span>
              </>
            )}
            <button className="text-button" onClick={onDemo}>רק להציץ בדוגמה</button>
          </div>
        </div>
        <ul className="hero-points">
          <li><Users size={15} aria-hidden="true" /> לכל בני הבית</li>
          <li><CalendarDays size={15} aria-hidden="true" /> משתלב ביומן</li>
          <li><ShieldCheck size={15} aria-hidden="true" /> פרטי ומאובטח</li>
        </ul>
        <HeroPreview />
      </section>
    </main>
  );
}

export function GoogleWelcome({
  account,
  onSelect,
  onSignOut,
}: {
  account: GoogleUser;
  onSelect: (mode: AccessFormMode) => void;
  onSignOut: () => void;
}) {
  const firstName = account.name.split(" ")[0];
  return (
    <main className="shell narrow">
      <div className="landing-glow" aria-hidden="true" />
      <section className="card form-card welcome-card" aria-labelledby="welcome-title">
        <NakiliLogo size={56} title="" />
        <h1 id="welcome-title">{firstName ? `שלום, ${firstName}!` : "ברוכים הבאים!"}</h1>
        <p className="muted">נשאר רק לבחור לאיזה בית להיכנס. מעכשיו תיכנסו תמיד עם Google, מכל מכשיר.</p>
        <div className="choice-list">
          <button className="choice-card" onClick={() => onSelect("create")}>
            <span className="choice-icon"><Home size={22} /></span>
            <span>
              <strong>פתיחת בית חדש</strong>
              <small>ואז מזמינים את בני הבית</small>
            </span>
            <ArrowLeft size={18} aria-hidden="true" />
          </button>
          <button className="choice-card" onClick={() => onSelect("code")}>
            <span className="choice-icon"><KeyRound size={22} /></span>
            <span>
              <strong>הצטרפות לבית קיים</strong>
              <small>עם קוד הזמנה או קוד שחזור</small>
            </span>
            <ArrowLeft size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="welcome-account">
          {account.email && <small className="muted">מחוברים בתור <bdi dir="ltr">{account.email}</bdi></small>}
          <button className="text-button" onClick={onSignOut}>
            <LogOut size={15} /> החלפת חשבון
          </button>
        </div>
      </section>
    </main>
  );
}

export function AccessForm({
  mode,
  loading,
  error,
  defaultNickname = "",
  onBack,
  onSubmit,
}: {
  mode: AccessFormMode;
  loading: boolean;
  error: string;
  defaultNickname?: string;
  onBack: () => void;
  onSubmit: (values: AccessValues) => void;
}) {
  const [name, setName] = useState("");
  const [nickname, setNickname] = useState(defaultNickname);
  const [code, setCode] = useState("");
  const [includeExamples, setIncludeExamples] = useState(true);
  const personal = mode === "code" && isPersonalCode(code);
  const ready = mode === "create"
    ? name.trim() && nickname.trim()
    : code.trim().length >= 8 && (personal || nickname.trim());

  return (
    <main className="shell narrow">
      <button className="text-button back-button" onClick={onBack}>
        <ArrowRight size={17} /> חזרה
      </button>
      <form
        className="card form-card"
        onSubmit={(event) => {
          event.preventDefault();
          if (ready && !loading) onSubmit({ name, nickname, code, includeExamples });
        }}
      >
        <NakiliLogo size={52} title="" />
        <h1>{mode === "create" ? "בית חדש" : "כניסה עם קוד"}</h1>
        <p className="muted">
          {mode === "create"
            ? "שני פרטים קטנים ומתחילים. אחר כך תוכלו להזמין את בני הבית."
            : "הדביקו את קוד ההזמנה שקיבלתם, או קוד שחזור אישי ששמרתם."}
        </p>
        {mode === "create" ? (
          <label>
            שם הבית
            <input
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="למשל: הבית של משפחת כהן"
              maxLength={80}
            />
          </label>
        ) : (
          <label>
            הקוד
            <input
              autoFocus
              dir="ltr"
              className="code-input"
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              placeholder="NKI-XXXXXXXX-XXXXXXXX"
              autoComplete="off"
              spellCheck={false}
              maxLength={32}
            />
            {personal && <small className="field-hint">קוד אישי — תחזרו בדיוק לפרופיל שלכם.</small>}
          </label>
        )}
        {!personal && (
          <label>
            איך לקרוא לך?
            <input
              value={nickname}
              onChange={(event) => setNickname(event.target.value)}
              placeholder="למשל: דני"
              maxLength={40}
            />
          </label>
        )}
        {mode === "create" && (
          <label className="switch-row">
            <input
              type="checkbox"
              checked={includeExamples}
              onChange={(event) => setIncludeExamples(event.target.checked)}
            />
            <span className="switch" aria-hidden="true" />
            <span>להתחיל עם כמה משימות לדוגמה</span>
          </label>
        )}
        {error && <div className="notice error" role="alert">{error}</div>}
        <button className="primary-button large" type="submit" disabled={loading || !ready}>
          {loading ? "רק רגע..." : mode === "create" ? "יצירת הבית" : personal ? "חזרה לבית" : "כניסה לבית"}
        </button>
      </form>
    </main>
  );
}

export function CodeReveal({
  code,
  householdName,
  withGoogle,
  onContinue,
}: {
  code: string;
  householdName: string;
  withGoogle: boolean;
  onContinue: () => void;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <main className="shell narrow">
      <section className="card form-card reveal">
        <span className="reveal-badge" aria-hidden="true">🎉</span>
        <h1>{householdName} מוכן!</h1>
        <p className="muted">
          {withGoogle
            ? "זה קוד ההזמנה לבני הבית — שלחו להם אותו. אתם עצמכם תמיד נכנסים עם Google."
            : "זה קוד הבית שלכם. שתפו אותו עם בני הבית, ושמרו אותו — בעזרתו נכנסים מחדש מכל מכשיר."}
        </p>
        <div className="code-box">
          <code>{code}</code>
          <button
            className="secondary-button"
            onClick={() => {
              void navigator.clipboard?.writeText(code);
              setCopied(true);
            }}
          >
            {copied ? <><Check size={16} /> הועתק</> : <><Copy size={16} /> העתקה</>}
          </button>
        </div>
        <p className="notice">
          {withGoogle
            ? "אפשר ליצור קוד הזמנה חדש בכל רגע בהגדרות."
            : "מטעמי פרטיות הקוד לא נשמר אצלנו בגלוי, ולכן לא נוכל להציג אותו שוב."}
        </p>
        <button className="primary-button large" onClick={onContinue}>
          {withGoogle ? "המשך לבית" : "שמרתי, אפשר להמשיך"}
        </button>
      </section>
    </main>
  );
}
