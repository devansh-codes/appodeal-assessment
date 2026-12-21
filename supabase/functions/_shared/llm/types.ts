/**
 * Provider-agnostic LLM interface. The extraction logic depends only on this,
 * so the provider can be swapped (or faked in tests) without touching it.
 */

export interface LlmRequest {
  system: string;
  user: string;
  /** JSON Schema the response must conform to (structured outputs). */
  jsonSchema: Record<string, unknown>;
  signal?: AbortSignal;
}

export interface LlmUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface LlmResponse {
  /** Concatenated text output. */
  text: string;
  /** Normalised stop reason. */
  stopReason: "end_turn" | "max_tokens" | "refusal" | "other";
  /** The model that actually served the request (may differ after a fallback). */
  model: string;
  usage: LlmUsage;
}

export interface LlmClient {
  readonly model: string;
  generate(request: LlmRequest): Promise<LlmResponse>;
}

/**
 * Failure talking to the provider, classified by what the caller should do:
 *  - timeout:      the request took too long. Retryable.
 *  - unavailable:  provider outage, overload or upstream rate limit. Retryable.
 *  - config:       bad key, unknown model or malformed request. Not
 *                  retryable; operator action needed.
 */
export type LlmErrorKind = "timeout" | "unavailable" | "config";

export class LlmError extends Error {
  readonly kind: LlmErrorKind;

  constructor(kind: LlmErrorKind, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "LlmError";
    this.kind = kind;
  }
}
