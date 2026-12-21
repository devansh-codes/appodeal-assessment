import { parseAuthCallback, toRedirectableUrl } from "./auth-callback";

jest.mock("expo-linking", () => ({ createURL: (path: string) => `aitaskmanager://${path}` }));

describe("parseAuthCallback", () => {
  it("extracts the session from a confirmation redirect", () => {
    expect(
      parseAuthCallback(
        "aitaskmanager://auth/callback#access_token=a.b.c&expires_in=3600&refresh_token=r1&type=signup",
      ),
    ).toEqual({ kind: "session", accessToken: "a.b.c", refreshToken: "r1", type: "signup" });
  });

  it("recognises a password-recovery link", () => {
    expect(
      parseAuthCallback("aitaskmanager://auth/callback#access_token=t&refresh_token=r&type=recovery"),
    ).toMatchObject({
      kind: "session",
      type: "recovery",
    });
  });

  it("works with Expo Go and web URLs", () => {
    expect(parseAuthCallback("exp://192.168.1.5:8081/--/auth/callback#access_token=t&refresh_token=r")).toMatchObject({
      kind: "session",
    });
    expect(parseAuthCallback("http://localhost:8081/auth/callback/#access_token=t&refresh_token=r")).toMatchObject({
      kind: "session",
    });
  });

  it("explains an expired or reused link", () => {
    const result = parseAuthCallback(
      "aitaskmanager://auth/callback#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid",
    );
    expect(result).toEqual({ kind: "error", message: expect.stringMatching(/expired or was already used/) });
  });

  it("reads errors from the query string too", () => {
    expect(parseAuthCallback("aitaskmanager://auth/callback?error=server_error")).toMatchObject({ kind: "error" });
  });

  it("treats a callback without tokens as an error", () => {
    expect(parseAuthCallback("aitaskmanager://auth/callback")).toMatchObject({ kind: "error" });
  });

  it("ignores URLs that are not auth callbacks", () => {
    expect(parseAuthCallback(null)).toBeNull();
    expect(parseAuthCallback("aitaskmanager://tasks/123#access_token=t&refresh_token=r")).toBeNull();
    expect(parseAuthCallback("aitaskmanager://")).toBeNull();
  });
});

describe("toRedirectableUrl", () => {
  it("swaps the simulator loopback IP for localhost, which Supabase accepts", () => {
    expect(toRedirectableUrl("exp://127.0.0.1:8081/--/auth/callback")).toBe("exp://localhost:8081/--/auth/callback");
  });

  it("leaves app-scheme, tunnel and hostname URLs unchanged", () => {
    for (const url of [
      "aitaskmanager://auth/callback",
      "exp://abc-anonymous-8081.exp.direct/--/auth/callback",
      "exp://c-dev-abc.on.expo.app/--/auth/callback",
      "exp://localhost:8081/--/auth/callback",
    ]) {
      expect(toRedirectableUrl(url)).toBe(url);
    }
  });

  it("drops raw-IP URLs, which Supabase's firewall rejects outright", () => {
    for (const url of [
      "exp://192.168.1.20:8081/--/auth/callback",
      "exp://100.110.197.234:8081/--/auth/callback",
      "exp://127.0.0.10:8081/--/auth/callback",
      "exp://[fe80::1]:8081/--/auth/callback",
    ]) {
      expect(toRedirectableUrl(url)).toBeUndefined();
    }
  });
});
