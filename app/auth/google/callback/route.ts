import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const intentSchema = z.object({
  mode: z.enum(["login", "link"]),
  userId: z.uuid().nullable(),
  flowId: z.string().nullable().optional(),
});

export async function GET(request: NextRequest) {
  const respond = (result: string) => {
    const response = NextResponse.redirect(new URL(`/?account=${result}`, request.url), 303);
    response.cookies.set("argenili-google-intent", "", { path: "/auth/google/callback", maxAge: 0 });
    response.headers.set("Referrer-Policy", "no-referrer");
    response.headers.set("Cache-Control", "no-store");
    return response;
  };
  let linkedId: string | null = null;
  const failure = () => respond(linkedId ? "link-failed" : "failed");
  const code = request.nextUrl.searchParams.get("code");

  try {
    const cookie = request.cookies.get("argenili-google-intent")?.value;
    if (!cookie || process.env.GOOGLE_SIGN_IN_ENABLED !== "true") return failure();
    const intent = intentSchema.parse(JSON.parse(cookie));
    linkedId = intent.mode === "link" ? intent.userId : null;
    if (!code || (intent.mode === "link" && !linkedId)) return failure();
    const supabase = await createSupabaseServerClient();
    if (linkedId) {
      const { data } = await supabase.auth.getUser();
      if (data.user?.id !== linkedId) return failure();
    }

    const { data, error } = await supabase.auth.exchangeCodeForSession(code, intent.flowId ? { flowId: intent.flowId } : undefined);
    if (error || !data.user || (linkedId && data.user.id !== linkedId)) return failure();
    return respond(linkedId ? "linked" : "signed-in");
  } catch {
    return failure();
  }
}
