import { NextResponse } from "next/server";
import { findMemberForUser } from "@/app/api/access/_helpers";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const origin = new URL(request.url).origin;
  const home = (outcome: string) => NextResponse.redirect(new URL(`/?account=${outcome}`, origin), 303);
  if (process.env.GOOGLE_SIGN_IN_ENABLED !== "true" || request.headers.get("origin") !== origin) {
    return home("failed");
  }

  try {
    const form = await request.formData();
    const mode = form.get("mode");
    if (mode !== "login" && mode !== "link") return home("failed");
    const failed = () => home(mode === "link" ? "link-failed" : "failed");

    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (!user && authError && authError.name !== "AuthSessionMissingError") return failed();
    if (user) {
      const { member, error } = await findMemberForUser(createSupabaseAdminClient(), user.id);
      if (error) return failed();
      if (mode === "login" && member) return home("use-link");
      if (mode === "link" && !member) return failed();
    } else if (mode === "link") {
      return failed();
    }

    const options = { redirectTo: `${origin}/auth/google/callback`, skipBrowserRedirect: true };
    const { data, error } = mode === "link"
      ? await supabase.auth.linkIdentity({ provider: "google", options })
      : await supabase.auth.signInWithOAuth({ provider: "google", options });
    if (error?.code === "manual_linking_disabled") return home("linking-disabled");
    if (error || !data.url) return failed();

    const response = NextResponse.redirect(data.url, 303);
    const intent = { mode, userId: mode === "link" ? user?.id : null, flowId: data.flowId };
    response.cookies.set("argenili-google-intent", JSON.stringify(intent), {
      httpOnly: true, secure: origin.startsWith("https:"), sameSite: "lax",
      path: "/auth/google/callback", maxAge: 600,
    });
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch {
    return home("failed");
  }
}
