// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/calendar/week/route";
import { DELETE } from "@/app/api/calendar/route";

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

  it("disconnects only the caller's member, not the household's other connections", async () => {
    const eq = vi.fn().mockResolvedValue({ error: null });
    mocks.from.mockReset().mockReturnValue({ delete: () => ({ eq }) });
    const request = new Request(`${origin}/api/calendar?household=${household}`, { method: "DELETE", headers: { origin } });
    expect(await (await DELETE(request)).json()).toEqual({ status: "unconnected" });
    expect(eq).toHaveBeenCalledExactlyOnceWith("member_id", member.id);
  });
});
