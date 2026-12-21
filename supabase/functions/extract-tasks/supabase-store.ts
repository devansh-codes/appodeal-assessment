/**
 * Supabase-backed authentication and extraction bookkeeping.
 *
 * Every database call uses a client carrying the *caller's* JWT, so RLS and
 * the SECURITY DEFINER functions see the real user. The function never needs
 * the service-role key (least privilege).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AuthenticatedUser, ExtractionOutcome, ExtractionStore, QuotaReservation } from "./handler.ts";

type UserScopedClient = Pick<SupabaseClient, "auth" | "rpc">;

/** Fallback wait if the database doesn't say how long until the next slot. */
const DEFAULT_RETRY_AFTER_SECONDS = 3600;

export function createSupabaseAuthenticator(makeClient: (authorization: string) => UserScopedClient) {
  return async function authenticate(authorization: string | null): Promise<AuthenticatedUser | null> {
    const match = authorization ? /^Bearer\s+(\S+)$/i.exec(authorization) : null;
    if (!match) return null;
    const token = match[1];

    const client = makeClient(`Bearer ${token}`);
    const { data, error } = await client.auth.getClaims(token);
    if (error || !data?.claims) return null;

    // The anon/publishable key is also a valid JWT. Require a real signed-in user.
    const { sub, role } = data.claims as { sub?: string; role?: string };
    if (!sub || role !== "authenticated") return null;

    return { userId: sub, store: createExtractionStore(client) };
  };
}

export function createExtractionStore(client: UserScopedClient): ExtractionStore {
  return {
    async reserve(inputChars: number): Promise<QuotaReservation> {
      const { data, error } = await client.rpc("start_ai_extraction", { p_input_chars: inputChars });
      if (error) {
        if (error.code === "PT429") {
          const retryAfter = Number.parseInt(error.hint ?? "", 10);
          return {
            ok: false,
            retryAfterSeconds: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : DEFAULT_RETRY_AFTER_SECONDS,
          };
        }
        throw new Error(`start_ai_extraction failed: ${error.code} ${error.message}`);
      }
      if (typeof data !== "string") throw new Error("start_ai_extraction returned no id");
      return { ok: true, extractionId: data };
    },

    async complete(extractionId: string, outcome: ExtractionOutcome): Promise<void> {
      const { error } = await client.rpc("finish_ai_extraction", {
        p_extraction_id: extractionId,
        p_succeeded: outcome.succeeded,
        p_model: outcome.model ?? null,
        p_task_count: outcome.taskCount ?? null,
        p_latency_ms: outcome.latencyMs,
        p_input_tokens: outcome.inputTokens ?? null,
        p_output_tokens: outcome.outputTokens ?? null,
        p_error_code: outcome.errorCode ?? null,
      });
      if (error) throw new Error(`finish_ai_extraction failed: ${error.code} ${error.message}`);
    },
  };
}
