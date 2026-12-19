// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/auth/google/route";
import { GET } from "@/app/auth/google/callback/route";

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  linkIdentity: vi.fn(),
  signInWithOAuth: vi.fn(),
  exchangeCodeForSession: vi.fn(),
  findMemberForUser: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ auth: mocks }),
  createSupabaseAdminClient: () => ({}),
}));
vi.mock("@/app/api/access/_helpers", () => ({ findMemberForUser: mocks.findMemberForUser }));

const origin = "https://planner.example";
const userId = "d6776301-c92a-4101-b998-58e61c647230";
const otherUser = "dc4b69ba-ad1d-40c2-9dcf-1f80808de22a";
const goToGoogle = { data: { url: "https://accounts.google.com/test", flowId: "test-flow" }, error: null };
function start(mode: string, from = origin) {
  return new Request(`${origin}/auth/google`, { method: "POST", headers: { origin: from }, body: new URLSearchParams({ mode }) });
}
function callback(mode: string, id: string | null, code = "test-code") {
  const request = new NextRequest(`${origin}/auth/google/callback?code=${code}&next=https://another.example`);
  request.cookies.set("argenili-google-intent", JSON.stringify({ mode, userId: id, flowId: "test-flow" }));
  return request;
}

describe("optional Google identity", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("GOOGLE_SIGN_IN_ENABLED", "true");
    mocks.getUser.mockResolvedValue({ data: { user: { id: userId } }, error: null });
    mocks.findMemberForUser.mockResolvedValue({ member: { id: "existing" }, error: null });
    mocks.signInWithOAuth.mockResolvedValue(goToGoogle);
    mocks.linkIdentity.mockResolvedValue(goToGoogle);
    mocks.exchangeCodeForSession.mockResolvedValue({ data: { user: { id: userId } }, error: null });
  });
  afterEach(() => vi.unstubAllEnvs());

  it("links the existing user instead of creating a new Google user", async () => {
    const response = await POST(start("link"));
    expect(response.headers.get("location")).toBe(goToGoogle.data.url);
    expect(mocks.signInWithOAuth).not.toHaveBeenCalled();
    expect(mocks.linkIdentity).toHaveBeenCalledWith({
      provider: "google", options: { redirectTo: `${origin}/auth/google/callback`, skipBrowserRedirect: true },
    });
    expect(response.cookies.get("argenili-google-intent")?.httpOnly).toBe(true);
    expect(response.cookies.get("argenili-google-intent")?.secure).toBe(true);
  });

  it("reports a disabled linking setting instead of a generic login failure", async () => {
    mocks.linkIdentity.mockResolvedValue({ data: { url: null }, error: { code: "manual_linking_disabled" } });
    expect((await POST(start("link"))).headers.get("location")).toBe(`${origin}/?account=linking-disabled`);
    mocks.linkIdentity.mockResolvedValue({ data: { url: null }, error: { code: "unexpected" } });
    expect((await POST(start("link"))).headers.get("location")).toBe(`${origin}/?account=link-failed`);
  });

  it("blocks account switching while an existing household session is active", async () => {
    const response = await POST(start("login"));
    expect(response.headers.get("location")).toBe(`${origin}/?account=use-link`);
    expect(mocks.signInWithOAuth).not.toHaveBeenCalled();
  });

  it("lets a signed-out user start Google login without calendar scopes", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: { name: "AuthSessionMissingError" } });
    expect((await POST(start("login"))).headers.get("location")).toBe(goToGoogle.data.url);
    expect(mocks.signInWithOAuth).toHaveBeenCalledWith({
      provider: "google", options: { redirectTo: `${origin}/auth/google/callback`, skipBrowserRedirect: true },
    });
  });

  it("verifies the linking session before exchange and redirects only to the app", async () => {
    expect((await GET(callback("link", userId))).headers.get("location")).toBe(`${origin}/?account=linked`);
    expect(mocks.exchangeCodeForSession).toHaveBeenCalledWith("test-code", { flowId: "test-flow" });
    mocks.exchangeCodeForSession.mockClear();
    mocks.getUser.mockResolvedValue({ data: { user: { id: otherUser } } });
    expect((await GET(callback("link", userId))).headers.get("location")).toBe(`${origin}/?account=link-failed`);
    expect(mocks.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it("does not start cross-origin form submissions or an unconfigured provider", async () => {
    expect((await POST(start("link", "https://other.example"))).headers.get("location")).toBe(`${origin}/?account=failed`);
    vi.stubEnv("GOOGLE_SIGN_IN_ENABLED", "false");
    expect((await POST(start("link"))).headers.get("location")).toBe(`${origin}/?account=failed`);
    expect(mocks.linkIdentity).not.toHaveBeenCalled();
  });
});
