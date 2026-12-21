/**
 * Claude implementation of LlmClient (official Anthropic TypeScript SDK).
 *
 * - Structured outputs (`output_config.format`) constrain the response to our
 *   JSON Schema.
 * - Low effort: extraction is a well-specified task, and latency matters in a
 *   mobile UI.
 * - The system prompt is marked cacheable. It is static, so repeat requests
 *   can reuse it (it only caches once long enough; there is no harm either way).
 * - Server-side refusal fallbacks are enabled for models that support them,
 *   so a safety-classifier false positive is retried on a fallback model
 *   instead of failing.
 * - The SDK retries transient failures (connection errors, 429, 5xx) itself.
 *   Errors are mapped to LlmError kinds using the SDK's typed error classes.
 */
import Anthropic from "@anthropic-ai/sdk";
import { type LlmClient, LlmError, type LlmRequest, type LlmResponse } from "./types.ts";

export const DEFAULT_ANTHROPIC_MODEL = "claude-opus-5-5";

/** Models that accept the server-side `fallbacks` parameter. */
const FALLBACK_CAPABLE = /^claude-(opus-5|fable-5|mythos-5|sonnet-5-5)/;

export interface AnthropicClientOptions {
  apiKey: string;
  model?: string;
  /** Per-attempt HTTP timeout. */
  timeoutMs?: number;
  maxRetries?: number;
  /** Custom fetch implementation (used by tests to simulate provider responses). */
  fetch?: typeof fetch;
}

export function createAnthropicClient(options: AnthropicClientOptions): LlmClient {
  const model = options.model ?? DEFAULT_ANTHROPIC_MODEL;
  const client = new Anthropic({
    apiKey: options.apiKey,
    timeout: options.timeoutMs ?? 25_000,
    maxRetries: options.maxRetries ?? 1,
    ...(options.fetch ? { fetch: options.fetch } : {}),
  });
  const useFallbacks = FALLBACK_CAPABLE.test(model);

  return {
    model,
    async generate(request: LlmRequest): Promise<LlmResponse> {
      let response: Anthropic.Beta.BetaMessage;
      try {
        response = await client.beta.messages.create(
          {
            model,
            max_tokens: 8000,
            ...(useFallbacks ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
            output_config: {
              effort: "low",
              format: { type: "json_schema", schema: request.jsonSchema },
            },
            system: [{ type: "text", text: request.system, cache_control: { type: "ephemeral" } }],
            messages: [{ role: "user", content: request.user }],
          },
          { signal: request.signal },
        );
      } catch (error) {
        throw toLlmError(error);
      }

      const text = response.content
        .filter((block): block is Anthropic.Beta.BetaTextBlock => block.type === "text")
        .map((block) => block.text)
        .join("");

      return {
        text,
        stopReason:
          response.stop_reason === "end_turn" ||
          response.stop_reason === "max_tokens" ||
          response.stop_reason === "refusal"
            ? response.stop_reason
            : "other",
        model: response.model,
        usage: {
          inputTokens:
            response.usage.input_tokens +
            (response.usage.cache_read_input_tokens ?? 0) +
            (response.usage.cache_creation_input_tokens ?? 0),
          outputTokens: response.usage.output_tokens,
        },
      };
    },
  };
}

/** Classifies SDK errors, most specific first. */
export function toLlmError(error: unknown): LlmError {
  if (error instanceof LlmError) return error;
  if (error instanceof Anthropic.APIUserAbortError) {
    return new LlmError("timeout", "The AI request was aborted.", { cause: error });
  }
  if (error instanceof Anthropic.APIConnectionTimeoutError) {
    return new LlmError("timeout", "The AI provider timed out.", { cause: error });
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return new LlmError("unavailable", "Couldn't reach the AI provider.", { cause: error });
  }
  if (
    error instanceof Anthropic.AuthenticationError ||
    error instanceof Anthropic.PermissionDeniedError ||
    error instanceof Anthropic.NotFoundError ||
    error instanceof Anthropic.BadRequestError
  ) {
    return new LlmError("config", `AI provider rejected the request (${error.status}).`, { cause: error });
  }
  if (error instanceof Anthropic.RateLimitError || error instanceof Anthropic.InternalServerError) {
    return new LlmError("unavailable", `AI provider is busy (${error.status}).`, { cause: error });
  }
  if (error instanceof Anthropic.APIError) {
    // 529 overloaded and other statuses without a dedicated class.
    return new LlmError("unavailable", `AI provider error (${error.status ?? "unknown"}).`, { cause: error });
  }
  if (error instanceof Error && error.name === "AbortError") {
    return new LlmError("timeout", "The AI request was aborted.", { cause: error });
  }
  return new LlmError("unavailable", "Unexpected error calling the AI provider.", { cause: error });
}
