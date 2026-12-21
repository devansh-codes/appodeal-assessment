/**
 * One error type for the whole app.
 *
 * Supabase Auth, PostgREST, the Edge Function and the network each fail
 * differently. Everything is normalised into AppError at the data-layer
 * boundary, so screens only deal with a user-facing message, a retry hint and
 * (where useful) a machine-readable code.
 */
import { type ApiErrorCode, ApiErrorBodySchema } from "@contract";
import { AuthError, FunctionsFetchError, FunctionsHttpError, FunctionsRelayError } from "@supabase/supabase-js";

export type AppErrorCode =
  | ApiErrorCode
  | "NETWORK"
  | "TIMEOUT"
  | "CANCELLED"
  | "NOT_FOUND"
  | "AUTH_INVALID_CREDENTIALS"
  | "AUTH_EMAIL_NOT_CONFIRMED"
  | "AUTH_USER_EXISTS"
  | "AUTH_WEAK_PASSWORD"
  | "AUTH_RATE_LIMITED"
  | "AUTH_SESSION_EXPIRED"
  | "UNKNOWN";

export class AppError extends Error {
  constructor(
    readonly code: AppErrorCode,
    message: string,
    readonly options: { retryable?: boolean; retryAfterSeconds?: number; cause?: unknown } = {},
  ) {
    super(message, { cause: options.cause });
    this.name = "AppError";
  }
  get retryable(): boolean {
    return this.options.retryable ?? false;
  }
}

const NETWORK_MESSAGE = "You appear to be offline. Check your connection and try again.";

function looksLikeNetworkError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return /network request failed|failed to fetch|network error|load failed/i.test(error.message);
}

const SERVER_HICCUP_MESSAGE = "We couldn't reach the server just now. Please try again.";

function looksLikeParseError(error: unknown): boolean {
  return (
    error instanceof Error &&
    /json parse error|unexpected token|unexpected character|not valid json/i.test(error.message)
  );
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && (error.name === "AbortError" || /aborted/i.test(error.message));
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------
export function toAuthError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  if (error instanceof AuthError) {
    switch (error.code) {
      case "invalid_credentials":
        return new AppError("AUTH_INVALID_CREDENTIALS", "Incorrect email or password.", { cause: error });
      case "email_not_confirmed":
        return new AppError(
          "AUTH_EMAIL_NOT_CONFIRMED",
          "Please confirm your email address first. Check your inbox for the link.",
          { cause: error },
        );
      case "user_already_exists":
      case "email_exists":
        return new AppError("AUTH_USER_EXISTS", "An account with this email already exists. Try signing in.", {
          cause: error,
        });
      case "same_password":
        return new AppError("AUTH_WEAK_PASSWORD", "Choose a password different from your current one.", {
          cause: error,
        });
      case "weak_password":
        return new AppError("AUTH_WEAK_PASSWORD", "That password is too weak. Use at least 8 characters.", {
          cause: error,
        });
      case "over_request_rate_limit":
      case "over_email_send_rate_limit":
        return new AppError("AUTH_RATE_LIMITED", "Too many attempts. Please wait a minute and try again.", {
          retryable: true,
          cause: error,
        });
      case "email_address_invalid":
        return new AppError("INVALID_REQUEST", "Please enter a valid email address.", { cause: error });
      case "session_expired":
      case "refresh_token_not_found":
      case "refresh_token_already_used":
        return new AppError("AUTH_SESSION_EXPIRED", "Your session has expired. Please sign in again.", {
          cause: error,
        });
    }
    if (error.status === 0 || looksLikeNetworkError(error)) {
      return new AppError("NETWORK", NETWORK_MESSAGE, { retryable: true, cause: error });
    }
    // A proxy, captive portal or gateway answered with an HTML page instead of
    // Auth's JSON. supabase-js surfaces the raw parser error; never show that.
    if (error.name === "AuthUnknownError" || looksLikeParseError(error)) {
      return new AppError("UNKNOWN", SERVER_HICCUP_MESSAGE, { retryable: true, cause: error });
    }
    return new AppError("UNKNOWN", error.message || "Authentication failed.", { cause: error });
  }
  return toAppError(error);
}

// ---------------------------------------------------------------------------
// Database (PostgREST)
// ---------------------------------------------------------------------------
interface PostgrestLikeError {
  code?: string;
  message: string;
  details?: string | null;
  hint?: string | null;
}

export function toDatabaseError(error: PostgrestLikeError | null | unknown): AppError {
  if (error instanceof AppError) return error;
  const e = error as PostgrestLikeError | null;
  if (!e || typeof e !== "object" || typeof e.message !== "string") return toAppError(error);

  if (looksLikeNetworkError(new Error(e.message))) {
    return new AppError("NETWORK", NETWORK_MESSAGE, { retryable: true, cause: error });
  }
  switch (e.code) {
    case "PGRST116": // no rows for .single()
      return new AppError("NOT_FOUND", "This task no longer exists.", { cause: error });
    case "PGRST301": // JWT expired
    case "PGRST303":
      return new AppError("AUTH_SESSION_EXPIRED", "Your session has expired. Please sign in again.", {
        cause: error,
      });
    case "23514": // check_violation
    case "22001": // string too long
    case "22P02": // invalid enum / uuid text
      return new AppError("INVALID_REQUEST", "Some of the values aren't valid. Please review and try again.", {
        cause: error,
      });
    case "42501": // insufficient_privilege / RLS
      return new AppError("UNAUTHORIZED", "You don't have permission to do that.", { cause: error });
  }
  return new AppError("UNKNOWN", "Something went wrong saving your changes. Please try again.", {
    retryable: true,
    cause: error,
  });
}

// ---------------------------------------------------------------------------
// Edge Function
// ---------------------------------------------------------------------------
export async function toFunctionError(error: unknown): Promise<AppError> {
  if (error instanceof AppError) return error;

  if (error instanceof FunctionsHttpError) {
    const response = error.context as Response | undefined;
    try {
      const body = ApiErrorBodySchema.safeParse(await response?.json());
      if (body.success) {
        const { code, message, retryable, retry_after_seconds } = body.data.error;
        return new AppError(code, message, { retryable, retryAfterSeconds: retry_after_seconds, cause: error });
      }
    } catch {
      // Body wasn't our JSON envelope (e.g. a gateway error page).
    }
    const status = response?.status ?? 0;
    if (status === 401) {
      return new AppError("UNAUTHORIZED", "Your session has expired. Please sign in again.", { cause: error });
    }
    if (status === 504 || status === 546) {
      return new AppError("AI_TIMEOUT", "The AI took too long to respond. Please try again.", {
        retryable: true,
        cause: error,
      });
    }
    return new AppError("AI_UNAVAILABLE", "The AI service is temporarily unavailable. Please try again shortly.", {
      retryable: true,
      cause: error,
    });
  }

  if (error instanceof FunctionsRelayError) {
    return new AppError("AI_UNAVAILABLE", "The AI service is temporarily unavailable. Please try again shortly.", {
      retryable: true,
      cause: error,
    });
  }

  if (error instanceof FunctionsFetchError) {
    const cause = (error.context as unknown) ?? error;
    if (isAbortError(cause)) return new AppError("CANCELLED", "Cancelled.", { cause: error });
    if (cause instanceof Error && /timeout/i.test(cause.name + cause.message)) {
      return new AppError("TIMEOUT", "The request timed out. Please try again.", { retryable: true, cause: error });
    }
    return new AppError("NETWORK", NETWORK_MESSAGE, { retryable: true, cause: error });
  }

  return toAppError(error);
}

// ---------------------------------------------------------------------------
// Fallback
// ---------------------------------------------------------------------------
export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  if (isAbortError(error)) return new AppError("CANCELLED", "Cancelled.", { cause: error });
  if (looksLikeNetworkError(error)) return new AppError("NETWORK", NETWORK_MESSAGE, { retryable: true, cause: error });
  return new AppError("UNKNOWN", "Something went wrong. Please try again.", { retryable: true, cause: error });
}

export function errorMessage(error: unknown): string {
  return toAppError(error).message;
}
