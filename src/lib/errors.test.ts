import {
  AuthApiError,
  AuthUnknownError,
  FunctionsFetchError,
  FunctionsHttpError,
  FunctionsRelayError,
} from "@supabase/supabase-js";
import { AppError, toAppError, toAuthError, toDatabaseError, toFunctionError } from "./errors";

const authError = (code: string, status = 400) => new AuthApiError("msg", status, code);

describe("toAuthError", () => {
  it.each([
    ["invalid_credentials", "AUTH_INVALID_CREDENTIALS", "Incorrect email or password."],
    ["email_not_confirmed", "AUTH_EMAIL_NOT_CONFIRMED", "confirm your email"],
    ["user_already_exists", "AUTH_USER_EXISTS", "already exists"],
    ["weak_password", "AUTH_WEAK_PASSWORD", "too weak"],
    ["over_request_rate_limit", "AUTH_RATE_LIMITED", "Too many attempts"],
  ])("maps %s to %s", (code, appCode, message) => {
    const e = toAuthError(authError(code));
    expect(e.code).toBe(appCode);
    expect(e.message).toContain(message);
  });

  it("maps fetch failures to NETWORK", () => {
    expect(toAuthError(new TypeError("Network request failed")).code).toBe("NETWORK");
  });

  it("never shows a raw parser error when the server answers with HTML", () => {
    const unknown = new AuthUnknownError("JSON Parse error: Unexpected character: <", new SyntaxError("<"));
    const e = toAuthError(unknown);
    expect(e.message).toBe("We couldn't reach the server just now. Please try again.");
    expect(e.retryable).toBe(true);
    expect(
      toAuthError(new AuthApiError("JSON Parse error: Unexpected character: <", 502, undefined)).message,
    ).not.toMatch(/JSON/);
  });
});

describe("toDatabaseError", () => {
  it.each([
    ["PGRST116", "NOT_FOUND"],
    ["PGRST301", "AUTH_SESSION_EXPIRED"],
    ["23514", "INVALID_REQUEST"],
    ["42501", "UNAUTHORIZED"],
    ["XX000", "UNKNOWN"],
  ])("maps %s to %s", (code, appCode) => {
    expect(toDatabaseError({ code, message: "boom" }).code).toBe(appCode);
  });

  it("detects network failures in the message", () => {
    expect(toDatabaseError({ message: "TypeError: Network request failed" }).code).toBe("NETWORK");
  });
});

describe("toFunctionError", () => {
  const httpError = (status: number, body: unknown) =>
    new FunctionsHttpError(new Response(typeof body === "string" ? body : JSON.stringify(body), { status }));

  it("uses the server's structured error envelope", async () => {
    const e = await toFunctionError(
      httpError(429, {
        error: { code: "RATE_LIMITED", message: "Try again in 10 minutes.", retryable: true, retry_after_seconds: 600 },
      }),
    );
    expect(e).toMatchObject({ code: "RATE_LIMITED", message: "Try again in 10 minutes." });
    expect(e.retryable).toBe(true);
    expect(e.options.retryAfterSeconds).toBe(600);
  });

  it("falls back on status when the body isn't our envelope", async () => {
    expect((await toFunctionError(httpError(401, "<html>"))).code).toBe("UNAUTHORIZED");
    expect((await toFunctionError(httpError(504, "Gateway Timeout"))).code).toBe("AI_TIMEOUT");
    expect((await toFunctionError(httpError(500, { unexpected: true }))).code).toBe("AI_UNAVAILABLE");
  });

  it("maps relay and fetch failures", async () => {
    expect((await toFunctionError(new FunctionsRelayError({}))).code).toBe("AI_UNAVAILABLE");
    expect((await toFunctionError(new FunctionsFetchError(new TypeError("Network request failed")))).code).toBe(
      "NETWORK",
    );
    const abort = new Error("The operation was aborted");
    abort.name = "AbortError";
    expect((await toFunctionError(new FunctionsFetchError(abort))).code).toBe("CANCELLED");
  });
});

describe("toAppError", () => {
  it("passes AppErrors through and wraps everything else", () => {
    const original = new AppError("NOT_FOUND", "gone");
    expect(toAppError(original)).toBe(original);
    expect(toAppError("weird").code).toBe("UNKNOWN");
    expect(toAppError(new TypeError("Failed to fetch")).code).toBe("NETWORK");
  });
});
