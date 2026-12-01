import { createHash, randomBytes } from "node:crypto";
import { addDays, format } from "date-fns";
import { NextResponse } from "next/server";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { demoStore } from "@/lib/demo-data";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";

export function hashAccessCode(code: string) {
  return createHash("sha256").update(code.trim().toUpperCase()).digest("hex");
}

export function createAccessCode() {
  const value = randomBytes(8).toString("hex").toUpperCase();
  return `NKI-${value.slice(0, 8)}-${value.slice(8, 16)}`;
}

export function createDevicePairingCode() {
  const value = randomBytes(8).toString("hex").toUpperCase();
  return `NKM-${value.slice(0, 8)}-${value.slice(8, 16)}`;
}

/** A personal recovery code: 80 random bits, so guessing one is not practical. */
export function createRecoveryCode() {
  const value = randomBytes(10).toString("hex").toUpperCase();
  return `NKR-${value.slice(0, 5)}-${value.slice(5, 10)}-${value.slice(10, 15)}-${value.slice(15, 20)}`;
}

export function errorResponse(caught: unknown) {
  const message = caught instanceof z.ZodError
    ? "נא למלא את כל השדות כראוי"
    : caught instanceof Error ? caught.message : "בקשה לא תקינה";
  return NextResponse.json({ error: message }, { status: 400 });
}

export async function seedExampleChores(admin: SupabaseClient, householdId: string) {
  const examples = demoStore.chores;
  const inserted = await admin
    .from("chores")
    .insert(examples.map((chore, index) => ({
      household_id: householdId,
      title: chore.title,
      description: chore.description,
      category: chore.category,
      icon: chore.icon,
      color: chore.color,
      sort_order: index + 1,
    })))
    .select("id,sort_order");
  if (inserted.error || !inserted.data) return false;

  const oneOffDate = format(addDays(new Date(), 3), "yyyy-MM-dd");
  const schedules = inserted.data.map((row) => {
    const chore = examples[row.sort_order - 1];
    return {
      chore_id: row.id,
      frequency: chore.frequency,
      weekdays: chore.frequency === "one_off" || chore.frequency === "monthly" ? [] : chore.weekdays,
      one_off_date: chore.frequency === "one_off" ? oneOffDate : null,
    };
  });
  const scheduled = await admin.from("chore_schedules").insert(schedules);
  return !scheduled.error;
}

export async function getUserOrCreateAnonymousSession() {
  const supabase = await createSupabaseServerClient();
  const admin = createSupabaseAdminClient();
  const current = await supabase.auth.getUser();

  if (current.data.user) {
    return { supabase, admin, user: current.data.user, session: null, error: null };
  }

  const anonymous = await supabase.auth.signInAnonymously();
  if (anonymous.error || !anonymous.data.user) {
    return {
      supabase,
      admin,
      user: null,
      session: null,
      error: anonymous.error ?? new Error("לא ניתן ליצור משתמש זמני"),
    };
  }

  return {
    supabase,
    admin,
    user: anonymous.data.user,
    session: anonymous.data.session,
    error: null,
  };
}

export async function findMemberForUser(
  admin: SupabaseClient,
  userId: string,
  householdId?: string,
) {
  let directQuery = admin
    .from("household_members")
    .select("id,household_id,nickname,role")
    .eq("user_id", userId);
  if (householdId) directQuery = directQuery.eq("household_id", householdId);
  const direct = await directQuery.limit(1).maybeSingle();
  if (direct.error) return { member: null, error: direct.error };
  if (direct.data) return { member: direct.data, error: null };

  const device = await admin
    .from("household_member_devices")
    .select("member_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (device.error || !device.data) return { member: null, error: device.error ?? null };

  let memberQuery = admin
    .from("household_members")
    .select("id,household_id,nickname,role")
    .eq("id", device.data.member_id);
  if (householdId) memberQuery = memberQuery.eq("household_id", householdId);
  const member = await memberQuery.maybeSingle();
  return { member: member.data, error: member.error };
}
