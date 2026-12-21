import { type ExtractTasksResponse, ExtractTasksResponseSchema } from "@contract";
import { deviceTimeZone } from "@/features/tasks/dates";
import { AppError, toFunctionError } from "@/lib/errors";
import { supabase } from "@/lib/supabase";

/** Client-side ceiling. The server budgets ~50s for the AI step. */
const REQUEST_TIMEOUT_MS = 60_000;

/**
 * Calls the extract-tasks Edge Function. supabase-js attaches the user's
 * access token automatically. The response is validated against the shared
 * contract, so a misbehaving server can't put malformed data in the UI.
 */
export async function requestExtraction(
  text: string,
  options: { signal?: AbortSignal } = {},
): Promise<ExtractTasksResponse> {
  const { data, error } = await supabase.functions.invoke("extract-tasks", {
    body: { text, timezone: deviceTimeZone() },
    signal: options.signal,
    timeout: REQUEST_TIMEOUT_MS,
  });
  if (error) throw await toFunctionError(error);

  const parsed = ExtractTasksResponseSchema.safeParse(data);
  if (!parsed.success) {
    throw new AppError("AI_INVALID_RESPONSE", "We received an unexpected response. Please try again.", {
      retryable: true,
      cause: parsed.error,
    });
  }
  return parsed.data;
}
