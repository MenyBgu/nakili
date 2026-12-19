"use client";

import { CircleCheck, KeyRound, LogIn } from "lucide-react";
import { useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export function GoogleAccountButton({ mode }: { mode: "login" | "link" }) {
  const [leaving, setLeaving] = useState(false);
  return (
    <form className="google-account-form" action="/auth/google" method="post" onSubmit={() => setLeaving(true)}>
      <input type="hidden" name="mode" value={mode} />
      <button type="submit" className="secondary-button" disabled={leaving}>
        <LogIn size={17} aria-hidden="true" />
        {leaving ? "מעבירים ל־Google…" : mode === "link" ? "קישור חשבון Google" : "כניסה עם Google"}
      </button>
    </form>
  );
}

export function GoogleAccountSettings() {
  const [status, setStatus] = useState<"loading" | "linked" | "unlinked" | "error">("loading");

  useEffect(() => {
    let active = true;
    void createSupabaseBrowserClient().auth.getUser().then(({ data, error }) => {
      if (!active) return;
      setStatus(error || !data.user ? "error"
        : data.user.identities?.some((identity) => identity.provider === "google") ? "linked" : "unlinked");
    }).catch(() => { if (active) setStatus("error"); });
    return () => { active = false; };
  }, []);

  return (
    <section className="card settings-card">
      <h2><KeyRound size={18} aria-hidden="true" /> כניסה עם Google</h2>
      {status === "linked" ? (
        <p className="account-linked"><CircleCheck size={17} aria-hidden="true" /> חשבון Google מקושר לבית הזה.</p>
      ) : status === "loading" ? (
        <p className="muted" role="status">בודקים חיבור…</p>
      ) : status === "error" ? (
        <p className="muted">לא הצלחנו לבדוק את החיבור. אפשר לרענן ולנסות שוב.</p>
      ) : (
        <>
          <p className="muted">חזרו לאותו בית גם ממכשיר חדש. הכניסה לא נותנת לארגני-לי גישה ליומן.</p>
          <GoogleAccountButton mode="link" />
        </>
      )}
    </section>
  );
}
