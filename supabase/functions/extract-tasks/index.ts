/**
 * Deno entry point for the extract-tasks Edge Function: wires the
 * runtime-agnostic handler to Supabase and Anthropic.
 *
 * Secrets (set with `supabase secrets set`, never shipped to the app):
 *   ANTHROPIC_API_KEY  required
 *   ANTHROPIC_MODEL    optional, defaults to claude-opus-5-5
 * Provided by the platform: SUPABASE_URL, SUPABASE_ANON_KEY /
 * SUPABASE_PUBLISHABLE_KEYS.
 */
import { createClient } from "@supabase/supabase-js";
import { createAnthropicClient } from "../_shared/llm/anthropic.ts";
import { createSupabaseAuthenticator } from "./supabase-store.ts";
import { createHandler, type Logger } from "./handler.ts";

function requireEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing required environment variable ${name}`);
  return value;
}

/** Supports both the legacy anon key and the newer publishable-keys variable. */
function resolvePublicKey(): string {
  const legacy = Deno.env.get("SUPABASE_ANON_KEY");
  if (legacy) return legacy;
  const raw = Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  if (!raw) throw new Error("Missing SUPABASE_ANON_KEY / SUPABASE_PUBLISHABLE_KEYS");
  try {
    const parsed = JSON.parse(raw) as Record<string, string>;
    return parsed.default ?? Object.values(parsed)[0];
  } catch {
    return raw;
  }
}

/** One JSON object per line, which Supabase's log explorer indexes. Never logs user text. */
const logger: Logger = {
  info: (event, fields) => console.log(JSON.stringify({ level: "info", event, ...fields })),
  error: (event, fields) => console.error(JSON.stringify({ level: "error", event, ...fields })),
};

const supabaseUrl = requireEnv("SUPABASE_URL");
const supabaseKey = resolvePublicKey();

const handler = createHandler({
  authenticate: createSupabaseAuthenticator((authorization) =>
    createClient(supabaseUrl, supabaseKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    }),
  ),
  llm: createAnthropicClient({
    apiKey: requireEnv("ANTHROPIC_API_KEY"),
    model: Deno.env.get("ANTHROPIC_MODEL") || undefined,
  }),
  logger,
});

Deno.serve(handler);
