/**
 * HTTP handler for POST /functions/v1/extract-tasks.
 *
 * It depends only on web-standard Request/Response and injected
 * collaborators, so it runs unchanged under Deno (index.ts) and in Node tests.
 *
 * Request lifecycle
 *   CORS preflight -> method check -> authenticate -> validate body
 *   -> reserve quota (rate limit + audit row) -> extract with a deadline
 *   -> record outcome -> respond
 *
 * Every failure returns the same JSON error envelope (contract.ts), so the
 * app can handle errors by code rather than by parsing messages.
 */
import {
  type ApiErrorBody,
  type ApiErrorCode,
  ExtractTasksRequestSchema,
  type ExtractTasksResponse,
  ExtractTasksResponseSchema,
} from "../_shared/contract.ts";
import { isValidTimeZone } from "../_shared/extraction/dates.ts";
import { ExtractionError, extractTasks } from "../_shared/extraction/extract.ts";
import type { LlmClient } from "../_shared/llm/types.ts";

// ---------------------------------------------------------------------------
// Collaborators (injected)
// ---------------------------------------------------------------------------
export type QuotaReservation = { ok: true; extractionId: string } | { ok: false; retryAfterSeconds: number };

export interface ExtractionOutcome {
  succeeded: boolean;
  model?: string;
  taskCount?: number;
  latencyMs: number;
  inputTokens?: number;
  outputTokens?: number;
  errorCode?: ApiErrorCode;
}

/** Persistence scoped to the authenticated user (backed by RLS-protected RPCs). */
export interface ExtractionStore {
  reserve(inputChars: number): Promise<QuotaReservation>;
  complete(extractionId: string, outcome: ExtractionOutcome): Promise<void>;
}

export interface AuthenticatedUser {
  userId: string;
  store: ExtractionStore;
}

export interface Logger {
  info(event: string, fields?: Record<string, unknown>): void;
  error(event: string, fields?: Record<string, unknown>): void;
}

export interface HandlerDeps {
  /** Resolves the caller from the Authorization header, or null if invalid. */
  authenticate(authorization: string | null): Promise<AuthenticatedUser | null>;
  llm: LlmClient;
  now?: () => Date;
  logger?: Logger;
  /** Overall budget for the AI step, including the repair attempt. */
  extractionTimeoutMs?: number;
}

// ---------------------------------------------------------------------------
// HTTP helpers
// ---------------------------------------------------------------------------
const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const STATUS_BY_CODE: Record<ApiErrorCode, number> = {
  UNAUTHORIZED: 401,
  METHOD_NOT_ALLOWED: 405,
  INVALID_REQUEST: 400,
  RATE_LIMITED: 429,
  AI_TIMEOUT: 504,
  AI_UNAVAILABLE: 503,
  AI_INVALID_RESPONSE: 502,
  AI_REFUSED: 422,
  INTERNAL: 500,
};

const RETRYABLE: ReadonlySet<ApiErrorCode> = new Set([
  "AI_TIMEOUT",
  "AI_UNAVAILABLE",
  "AI_INVALID_RESPONSE",
  "INTERNAL",
]);

const USER_MESSAGES: Record<ApiErrorCode, string> = {
  UNAUTHORIZED: "Your session has expired. Please sign in again.",
  METHOD_NOT_ALLOWED: "Method not allowed.",
  INVALID_REQUEST: "The request was invalid.",
  RATE_LIMITED: "You've reached the hourly limit for AI extractions.",
  AI_TIMEOUT: "The AI took too long to respond. Please try again.",
  AI_UNAVAILABLE: "The AI service is temporarily unavailable. Please try again shortly.",
  AI_INVALID_RESPONSE: "The AI returned a response we couldn't use. Please try again or rephrase your text.",
  AI_REFUSED: "The AI couldn't process this text. Please rephrase it and try again.",
  INTERNAL: "Something went wrong on our side. Please try again.",
};

function json(status: number, body: unknown, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json", ...extraHeaders },
  });
}

const MAX_BODY_BYTES = 64 * 1024;
const TOO_LARGE = "Request body is too large.";

function errorResponse(
  code: ApiErrorCode,
  options: { message?: string; retryAfterSeconds?: number; details?: Record<string, string> } = {},
): Response {
  const body: ApiErrorBody = {
    error: {
      code,
      message: options.message ?? USER_MESSAGES[code],
      retryable: RETRYABLE.has(code) || code === "RATE_LIMITED",
      ...(options.retryAfterSeconds ? { retry_after_seconds: options.retryAfterSeconds } : {}),
      ...(options.details ? { details: options.details } : {}),
    },
  };
  const headers: Record<string, string> = options.retryAfterSeconds
    ? { "Retry-After": String(options.retryAfterSeconds) }
    : {};
  return json(STATUS_BY_CODE[code], body, headers);
}

const silentLogger: Logger = { info() {}, error() {} };

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------
export function createHandler(deps: HandlerDeps): (request: Request) => Promise<Response> {
  const now = deps.now ?? (() => new Date());
  const logger = deps.logger ?? silentLogger;
  const timeoutMs = deps.extractionTimeoutMs ?? 50_000;

  return async function handle(request: Request): Promise<Response> {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
    if (request.method !== "POST") return errorResponse("METHOD_NOT_ALLOWED");

    const requestId = crypto.randomUUID();
    const startedAt = Date.now();

    // --- Authentication --------------------------------------------------
    let user: AuthenticatedUser | null;
    try {
      user = await deps.authenticate(request.headers.get("Authorization"));
    } catch (error) {
      logger.error("auth_failed", { requestId, error: describe(error) });
      return errorResponse("INTERNAL");
    }
    if (!user) return errorResponse("UNAUTHORIZED");

    // --- Validation ------------------------------------------------------
    // The largest valid body (8,000 characters, even fully \u-escaped) is well under 64 KiB.
    const declaredLength = Number(request.headers.get("content-length") ?? 0);
    if (declaredLength > MAX_BODY_BYTES) return errorResponse("INVALID_REQUEST", { message: TOO_LARGE });
    let payload: unknown;
    try {
      const raw = await request.text();
      if (raw.length > MAX_BODY_BYTES) return errorResponse("INVALID_REQUEST", { message: TOO_LARGE });
      payload = JSON.parse(raw);
    } catch {
      return errorResponse("INVALID_REQUEST", { message: "Request body must be valid JSON." });
    }
    const parsed = ExtractTasksRequestSchema.safeParse(payload);
    if (!parsed.success) {
      const details: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.join(".") || "body";
        details[key] ??= issue.message;
      }
      return errorResponse("INVALID_REQUEST", {
        message: Object.values(details)[0] ?? "The request was invalid.",
        details,
      });
    }
    const { text, timezone } = parsed.data;
    if (!isValidTimeZone(timezone)) {
      return errorResponse("INVALID_REQUEST", {
        message: "Unknown time zone.",
        details: { timezone: "Must be an IANA time zone such as Europe/Kyiv." },
      });
    }

    // --- Quota -----------------------------------------------------------
    let reservation: QuotaReservation;
    try {
      reservation = await user.store.reserve(text.length);
    } catch (error) {
      logger.error("quota_reserve_failed", { requestId, userId: user.userId, error: describe(error) });
      return errorResponse("INTERNAL");
    }
    if (!reservation.ok) {
      logger.info("rate_limited", { requestId, userId: user.userId });
      return errorResponse("RATE_LIMITED", {
        message: `You've reached the hourly limit for AI extractions. Try again in ${formatWait(reservation.retryAfterSeconds)}.`,
        retryAfterSeconds: reservation.retryAfterSeconds,
      });
    }
    const { extractionId } = reservation;

    // --- Extraction ------------------------------------------------------
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const result = await extractTasks({ text, timezone, now: now(), signal: controller.signal }, deps.llm);

      const body: ExtractTasksResponse = ExtractTasksResponseSchema.parse({
        extraction_id: extractionId,
        tasks: result.tasks,
        warnings: result.warnings,
        reference_date: result.referenceDate,
      });

      await safeComplete(
        user,
        extractionId,
        {
          succeeded: true,
          model: result.model,
          taskCount: result.tasks.length,
          latencyMs: Date.now() - startedAt,
          inputTokens: result.usage.inputTokens,
          outputTokens: result.usage.outputTokens,
        },
        logger,
        requestId,
      );

      logger.info("extraction_succeeded", {
        requestId,
        userId: user.userId,
        extractionId,
        model: result.model,
        taskCount: result.tasks.length,
        warningCount: result.warnings.length,
        attempts: result.attempts,
        inputChars: text.length,
        latencyMs: Date.now() - startedAt,
        ...result.usage,
      });
      return json(200, body);
    } catch (error) {
      const code: ApiErrorCode = error instanceof ExtractionError ? error.code : "INTERNAL";
      const usage = error instanceof ExtractionError ? error.usage : undefined;

      await safeComplete(
        user,
        extractionId,
        {
          succeeded: false,
          model: deps.llm.model,
          latencyMs: Date.now() - startedAt,
          inputTokens: usage?.inputTokens,
          outputTokens: usage?.outputTokens,
          errorCode: code,
        },
        logger,
        requestId,
      );

      logger.error("extraction_failed", {
        requestId,
        userId: user.userId,
        extractionId,
        code,
        error: describe(error),
        latencyMs: Date.now() - startedAt,
      });
      return errorResponse(code);
    } finally {
      clearTimeout(timer);
    }
  };
}

/** Recording the outcome is best-effort: it must never fail the user's request. */
async function safeComplete(
  user: AuthenticatedUser,
  extractionId: string,
  outcome: ExtractionOutcome,
  logger: Logger,
  requestId: string,
): Promise<void> {
  try {
    await user.store.complete(extractionId, outcome);
  } catch (error) {
    logger.error("extraction_record_failed", { requestId, extractionId, error: describe(error) });
  }
}

function formatWait(seconds: number): string {
  if (seconds < 90) return `${seconds} seconds`;
  return `${Math.ceil(seconds / 60)} minutes`;
}

function describe(error: unknown): string {
  if (error instanceof Error) {
    const cause = error.cause instanceof Error ? ` (cause: ${error.cause.message})` : "";
    return `${error.name}: ${error.message}${cause}`;
  }
  return String(error);
}
