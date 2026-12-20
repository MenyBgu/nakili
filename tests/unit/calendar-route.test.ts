// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/calendar/week/route";
import { DELETE, PUT } from "@/app/api/calendar/route";
import { GET as getColors, PUT as changeColor } from "@/app/api/calendar/colors/route";

const mocks = vi.hoisted(() => ({
  member: vi.fn(), from: vi.fn(), google: vi.fn(), token: vi.fn(), scoped: vi.fn(),
}));

vi.mock("@/lib/google-calendar-server", () => ({
  googleCalendarConfig: () => ({}),
  getCalendarAccessToken: mocks.token,
  readGoogleWeek: mocks.google,
  GoogleCalendarError: class extends Error {},
}));
vi.mock("@/app/api/calendar/_shared", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/app/api/calendar/_shared")>();
  return { ...actual, calendarMember: mocks.member };
});

const origin = "https://planner.example";
const household = "f599737f-85e9-4be6-90d0-77d41b022684";
const member = { id: "member-1" };
const connection = { member_id: member.id, revision: "connected-1", refresh_token: "fake-safely-stored-token" };
const week = new Request(`${origin}/api/calendar/week?household=${household}&start=2026-07-12`);
const event = { memberId: member.id, title: null, start: "2026-07-14T13:00:00Z", end: "2026-07-14T14:00:00Z", allDay: false };

function scopedRows(rows: unknown[]) {
  const data = { data: rows, error: null };
  return {
    select: () => ({ eq: (column: string, value: string) => {
      mocks.scoped(column, value);
      return { not: () => Object.assign(Promise.resolve(data), { returns: () => Promise.resolve(data) }) };
    } }),
  };
}

describe("private household calendar routes", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.member.mockResolvedValue({ member, admin: { from: mocks.from } });
    mocks.token.mockResolvedValue("fake-google-oauth-token");
    mocks.google.mockResolvedValue([event]);
    mocks.from.mockReturnValueOnce({ select: () => ({ eq: () => ({ single: async () => ({ data: { timezone: "Asia/Jerusalem" } }) }) }) })
      .mockReturnValueOnce(scopedRows([connection]))
      .mockReturnValueOnce(scopedRows([connection]));
  });

  it("only requests this household's seven days and returns no credentials", async () => {
    const result = await GET(week);
    expect(result.status).toBe(200);
    expect(result.headers.get("cache-control")).toBe("private, no-store");
    expect(await result.json()).toEqual({ events: [event], incomplete: false });
    expect(mocks.scoped.mock.calls).toEqual([
      ["household_members.household_id", household], ["household_members.household_id", household],
    ]);
    expect(mocks.google).toHaveBeenCalledWith(
      "fake-google-oauth-token", connection, "2026-07-11T21:00:00.000Z", "2026-07-18T21:00:00.000Z", "Asia/Jerusalem",
    );
  });

  it("does not look up any calendar for a non-member", async () => {
    mocks.member.mockResolvedValue(null);
    expect((await GET(week)).status).toBe(403);
    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.google).not.toHaveBeenCalled();
  });

  it("drops events if the member disconnected while their week was being fetched", async () => {
    mocks.from.mockReset()
      .mockReturnValueOnce({ select: () => ({ eq: () => ({ single: async () => ({ data: { timezone: "Asia/Jerusalem" } }) }) }) })
      .mockReturnValueOnce(scopedRows([connection])).mockReturnValueOnce(scopedRows([]));
    expect(await (await GET(week)).json()).toEqual({ events: [], incomplete: false });
  });

  it("uses the current shared color without exposing calendar connection data", async () => {
    mocks.from.mockReset()
      .mockReturnValueOnce({ select: () => ({ eq: () => ({ single: async () => ({ data: { timezone: "Asia/Jerusalem" } }) }) }) })
      .mockReturnValueOnce(scopedRows([connection]))
      .mockReturnValueOnce(scopedRows([{ ...connection, color: "white" }]));
    expect(await (await GET(week)).json()).toEqual({ events: [{ ...event, color: "white" }], incomplete: false });
  });

  function colorRequest(color: string) {
    return new Request(`${origin}/api/calendar`, {
      method: "PUT",
      headers: { origin, "Content-Type": "application/json" },
      body: JSON.stringify({ householdId: household, color, memberId: "ignored" }),
    });
  }

  it("saves a color for the requesting member and rejects colors outside the palette", async () => {
    const eq = vi.fn(() => ({ select: () => ({ maybeSingle: async () => ({ data: { color: "blue" } }) }) }));
    const update = vi.fn(() => ({ eq }));
    mocks.from.mockReset().mockReturnValue({ update });
    expect((await PUT(colorRequest("green"))).status).toBe(400);
    expect(update).not.toHaveBeenCalled();
    expect(await (await PUT(colorRequest("blue"))).json()).toEqual({ color: "blue" });
    expect(update).toHaveBeenCalledExactlyOnceWith({ color: "blue", color_household_id: household });
    expect(eq).toHaveBeenCalledExactlyOnceWith("member_id", member.id);
  });

  it("reports a conflicting household color without overwriting it", async () => {
    mocks.from.mockReset().mockReturnValue({
      update: () => ({ eq: () => ({ select: () => ({ maybeSingle: async () => ({ error: { code: "23505" } }) }) }) }),
    });
    expect((await PUT(colorRequest("red"))).status).toBe(409);
  });

  it("counts a named event and its busy duplicate once without hiding anyone else's availability", async () => {
    const named = { ...event, title: "חוג" };
    const otherMember = { ...event, memberId: "member-2" };
    const otherSlot = { ...event, end: "2026-07-14T15:00:00Z" };
    mocks.google.mockResolvedValue([event, named, otherMember, otherSlot]);
    expect(await (await GET(week)).json()).toEqual({ events: [named, otherMember, otherSlot], incomplete: false });
  });

  const targetMemberId = "da7328b2-a0db-4739-8d08-3108740c6d08";
  function managerRequest(color: string | null) {
    return new Request(`${origin}/api/calendar/colors`, {
      method: "PUT", headers: { origin, "Content-Type": "application/json" },
      body: JSON.stringify({ householdId: household, memberId: targetMemberId, color }),
    });
  }

  it("denies calendar color administration to a regular member", async () => {
    mocks.member.mockResolvedValue({ member: { ...member, role: "member" }, admin: { from: mocks.from } });
    expect((await getColors(new Request(`${origin}/api/calendar/colors?household=${household}`))).status).toBe(403);
    expect((await changeColor(managerRequest("blue"))).status).toBe(403);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("restricts manager changes to a member of their own household", async () => {
    mocks.member.mockResolvedValue({ member: { ...member, role: "owner" }, admin: { from: mocks.from } });
    const memberQuery = { eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: null }) };
    mocks.from.mockReset().mockReturnValueOnce({ select: () => memberQuery });
    expect((await changeColor(managerRequest("blue"))).status).toBe(403);
    expect(memberQuery.eq.mock.calls).toEqual([["id", targetMemberId], ["household_id", household]]);
    expect(mocks.from).toHaveBeenCalledExactlyOnceWith("household_members");
  });

  it("lets a manager free a color only in their household", async () => {
    mocks.member.mockResolvedValue({ member: { ...member, role: "owner" }, admin: { from: mocks.from } });
    const saved = { eq: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(), maybeSingle: async () => ({ data: { color: null } }) };
    const update = vi.fn(() => saved);
    mocks.from.mockReset()
      .mockReturnValueOnce({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: targetMemberId } }) }) }) }) })
      .mockReturnValueOnce({ update });
    expect(await (await changeColor(managerRequest(null))).json()).toEqual({ color: null });
    expect(update).toHaveBeenCalledExactlyOnceWith({ color: null, color_household_id: null });
    expect(saved.eq.mock.calls).toEqual([["member_id", targetMemberId], ["color_household_id", household]]);
  });

  it("disconnects only the caller's member, not the household's other connections", async () => {
    const eq = vi.fn().mockResolvedValue({ error: null });
    mocks.from.mockReset().mockReturnValue({ delete: () => ({ eq }) });
    const request = new Request(`${origin}/api/calendar?household=${household}`, { method: "DELETE", headers: { origin } });
    expect(await (await DELETE(request)).json()).toEqual({ status: "unconnected" });
    expect(eq).toHaveBeenCalledExactlyOnceWith("member_id", member.id);
  });
});
