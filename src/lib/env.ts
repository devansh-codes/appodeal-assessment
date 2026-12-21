/**
 * Public runtime configuration, validated once at startup.
 *
 * Only values that are safe to ship in the app binary live here. The
 * Supabase publishable (anon) key is designed to be public: data is protected
 * by Row Level Security, not by keeping this key secret. The LLM API key is
 * never in the app. It lives only in the Edge Function's secrets.
 */
import { z } from "zod";

const EnvSchema = z.object({
  supabaseUrl: z.url({ error: "EXPO_PUBLIC_SUPABASE_URL is missing or not a valid URL" }),
  supabaseKey: z
    .string({ error: "EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY is missing" })
    .min(20, "EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY looks too short"),
});

export type Env = z.infer<typeof EnvSchema>;

export type EnvResult = { ok: true; env: Env } | { ok: false; error: string };

export function readEnv(source: Record<string, string | undefined>): EnvResult {
  const parsed = EnvSchema.safeParse({
    supabaseUrl: source.EXPO_PUBLIC_SUPABASE_URL,
    supabaseKey: source.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? source.EXPO_PUBLIC_SUPABASE_ANON_KEY,
  });
  if (parsed.success) return { ok: true, env: parsed.data };
  return { ok: false, error: parsed.error.issues.map((i) => i.message).join("\n") };
}

// Expo inlines EXPO_PUBLIC_* variables at build time, but only when they are
// accessed with literal dot notation like this.
export const envResult = readEnv({
  EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  EXPO_PUBLIC_SUPABASE_ANON_KEY: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
});
