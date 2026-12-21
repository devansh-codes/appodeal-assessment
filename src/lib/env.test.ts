import { readEnv } from "./env";

describe("readEnv", () => {
  it("accepts a URL and publishable key", () => {
    const r = readEnv({
      EXPO_PUBLIC_SUPABASE_URL: "https://abc.supabase.co",
      EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_0123456789abcdef",
    });
    expect(r).toEqual({
      ok: true,
      env: { supabaseUrl: "https://abc.supabase.co", supabaseKey: "sb_publishable_0123456789abcdef" },
    });
  });
  it("falls back to the legacy anon key name", () => {
    const r = readEnv({
      EXPO_PUBLIC_SUPABASE_URL: "https://abc.supabase.co",
      EXPO_PUBLIC_SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiJ9.legacy",
    });
    expect(r.ok).toBe(true);
  });
  it("reports every missing value", () => {
    const r = readEnv({});
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error).toMatch(/SUPABASE_URL/);
      expect(r.error).toMatch(/PUBLISHABLE_KEY/);
    }
  });
});
