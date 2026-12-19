// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/calendar/connect/route";
import { GET } from "@/app/api/calendar/callback/route";

const mocks = vi.hoisted(() => ({ member: vi.fn(), exchange: vi.fn(), upsert: vi.fn() }));
vi.mock("@/lib/google-calendar-server", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/google-calendar-server")>(),
  exchangeGoogleToken: mocks.exchange,
}));
vi.mock("@/app/api/calendar/_shared", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/app/api/calendar/_shared")>(),
  calendarMember: mocks.member,
}));

const origin = "https://planner.example";
const householdId = "f599737f-85e9-4be6-90d0-77d41b022684";
const memberId = "fbf2bf2e-c686-4554-b6ab-331d19edee9e";
const userId = "d6776301-c92a-4101-b998-58e61c647230";
const callback = `${origin}/api/calendar/callback`;
const calendarScope = "https://www.googleapis.com/auth/calendar.";
const fakeRefresh = "test-token-not-a-real-refresh-token";

async function start(mode: "busy" | "titles") {
  const response = await POST(new Request(`${origin}/api/calendar/connect`, {
    method: "POST", headers: { origin }, body: new URLSearchParams({ householdId, mode }),
  }));
  const url = new URL(response.headers.get("location")!);
  const cookie = response.cookies.get("argenili-calendar-state")!;
  const finish = (state: string) => {
    const request = new NextRequest(`${callback}?code=example&state=${state}`);
    request.cookies.set(cookie.name, cookie.value);
    return GET(request);
  };
  return { url, cookie, finish };
}

describe("Google Calendar opt-in", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("GOOGLE_CALENDAR_CLIENT_ID", "test-client");
    vi.stubEnv("GOOGLE_CALENDAR_CLIENT_SECRET", "test-secret");
    vi.stubEnv("GOOGLE_CALENDAR_REDIRECT_URI", callback);
    vi.stubEnv("GOOGLE_CALENDAR_TOKEN_KEY", Buffer.alloc(32, 1).toString("base64"));
    mocks.member.mockResolvedValue({
      user: { id: userId }, member: { id: memberId },
      admin: { from: () => ({
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ error: null }) }) }),
        upsert: mocks.upsert,
      }) },
    });
    mocks.upsert.mockResolvedValue({ error: null });
  });
  afterEach(() => vi.unstubAllEnvs());

  it("requests only free/busy for the minimal choice and persists no plaintext token", async () => {
    const { url, cookie, finish } = await start("busy");
    expect(url.searchParams.get("scope")).toBe(`${calendarScope}freebusy`);
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(cookie.httpOnly).toBe(true);
    mocks.exchange.mockResolvedValue({ refresh_token: fakeRefresh, scope: `${calendarScope}freebusy` });
    const response = await finish(url.searchParams.get("state")!);
    expect(response.headers.get("location")).toBe(`${origin}/?calendar=connected`);
    const [saved] = mocks.upsert.mock.calls[0];
    expect(saved).toMatchObject({ member_id: memberId, mode: "busy", calendar_id: "primary" });
    expect(saved.refresh_token).not.toContain(fakeRefresh);
  });

  it("keeps titles private until a specific owned calendar is chosen", async () => {
    const { url, finish } = await start("titles");
    const scopes = `${calendarScope}events.owned.readonly ${calendarScope}calendarlist.readonly`;
    expect(url.searchParams.get("scope")).toBe(scopes);
    mocks.exchange.mockResolvedValue({ refresh_token: fakeRefresh, scope: scopes });
    expect((await finish(url.searchParams.get("state")!)).headers.get("location")).toBe(`${origin}/?calendar=choose`);
    expect(mocks.upsert.mock.calls[0][0]).toMatchObject({ mode: "titles", calendar_id: null });
  });

  it("rejects mismatched callbacks and missing permissions without changing the saved connection", async () => {
    const { url, finish } = await start("titles");
    expect((await finish("wrong-state")).headers.get("location")).toBe(`${origin}/?calendar=failed`);
    expect(mocks.exchange).not.toHaveBeenCalled();
    mocks.exchange.mockResolvedValue({ refresh_token: fakeRefresh, scope: `${calendarScope}freebusy` });
    expect((await finish(url.searchParams.get("state")!)).headers.get("location")).toBe(`${origin}/?calendar=failed`);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });
});
