import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createRecoveryCode,
  errorResponse,
  findMemberForUser,
  hashAccessCode,
} from "@/app/api/access/_helpers";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";

const bodySchema = z.object({
  householdId: z.string().uuid(),
});

/** Creates (or replaces) the signed-in member's personal recovery code. */
export async function POST(request: Request) {
  try {
    const body = bodySchema.parse(await request.json());
    const supabase = await createSupabaseServerClient();
    const admin = createSupabaseAdminClient();
    const { data } = await supabase.auth.getUser();
    if (!data.user) {
      return NextResponse.json({ error: "צריך להיות מחוברים לבית" }, { status: 401 });
    }

    const { member, error } = await findMemberForUser(admin, data.user.id, body.householdId);
    if (error || !member) {
      return NextResponse.json({ error: "אין הרשאה לבית הזה" }, { status: 403 });
    }

    const code = createRecoveryCode();
    const saved = await admin
      .from("household_member_recovery_codes")
      .upsert(
        { member_id: member.id, code_hash: hashAccessCode(code), created_at: new Date().toISOString() },
        { onConflict: "member_id" },
      );
    if (saved.error) {
      const missing = ["42P01", "PGRST205"].includes(saved.error.code ?? "");
      return NextResponse.json(
        { error: missing ? "צריך להריץ את מיגרציה 0010 ב־Supabase כדי ליצור קוד שחזור" : "יצירת קוד השחזור נכשלה" },
        { status: 500 },
      );
    }

    return NextResponse.json({ code });
  } catch (caught) {
    return errorResponse(caught);
  }
}
