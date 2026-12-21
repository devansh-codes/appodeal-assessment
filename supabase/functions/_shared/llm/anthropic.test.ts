/**
 * Drives the real Anthropic SDK against a fake `fetch`, which verifies the
 * exact request we send and how real HTTP failures are classified.
 */
import { createAnthropicClient } from "./anthropic.ts";
import { LlmError } from "./types.ts";

type Call = { url: string; body: Record<string, unknown>; headers: Headers };

function fakeFetch(...responses: Array<() => Response>) {
  const calls: Call[] = [];
  const impl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const rawHeaders = init?.headers as { get?: unknown } | undefined;
    calls.push({
      url: String(input),
      body: init?.body ? JSON.parse(String(init.body)) : {},
      // The SDK may pass a Headers instance from another realm; use it directly.
      headers: typeof rawHeaders?.get === "function" ? (rawHeaders as Headers) : new Headers(init?.headers),
    });
    const next = responses.shift();
    if (!next) throw new Error("fakeFetch: no response left");
    return next();
  }) as typeof fetch;
  return { impl, calls };
}

const jsonResponse =
  (status: number, body: unknown, headers: Record<string, string> = {}) =>
  () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json", "request-id": "req_test", ...headers },
    });

const message = (overrides: Record<string, unknown> = {}) => ({
  id: "msg_1",
  type: "message",
  role: "assistant",
  model: "claude-opus-5-5",
  content: [{ type: "text", text: '{"tasks":[]}' }],
  stop_reason: "end_turn",
  stop_sequence: null,
  usage: { input_tokens: 1200, output_tokens: 80, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
  ...overrides,
});

const request = { system: "SYS", user: "USER", jsonSchema: { type: "object" } };

describe("createAnthropicClient", () => {
  it("sends a structured-output request with the expected parameters", async () => {
    const { impl, calls } = fakeFetch(jsonResponse(200, message()));
    const client = createAnthropicClient({ apiKey: "test-key", fetch: impl, maxRetries: 0 });
    await client.generate(request);

    expect(calls).toHaveLength(1);
    const { url, body, headers } = calls[0];
    expect(url).toContain("/v1/messages");
    // SDK v1 sends the API key as a bearer token.
    expect(headers.get("authorization")).toBe("Bearer test-key");
    expect(headers.get("anthropic-beta")).toContain("server-side-fallback-2026-07-01");
    expect(body).toMatchObject({
      model: "claude-opus-5-5",
      fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema", schema: { type: "object" } } },
      system: [{ type: "text", text: "SYS", cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: "USER" }],
    });
    // Sampling parameters are rejected by current models; never send them.
    expect(body).not.toHaveProperty("temperature");
    expect(body).not.toHaveProperty("thinking");
  });

  it("omits fallbacks for models that don't support them", async () => {
    const { impl, calls } = fakeFetch(jsonResponse(200, message({ model: "claude-haiku-5-5" })));
    const client = createAnthropicClient({ apiKey: "k", model: "claude-haiku-5-5", fetch: impl, maxRetries: 0 });
    await client.generate(request);
    expect(calls[0].body).not.toHaveProperty("fallbacks");
    expect(calls[0].headers.get("anthropic-beta") ?? "").not.toContain("server-side-fallback");
  });

  it("returns concatenated text, normalised stop reason, served model and total input tokens", async () => {
    const { impl } = fakeFetch(
      jsonResponse(
        200,
        message({
          model: "claude-opus-4-8",
          content: [
            { type: "thinking", thinking: "", signature: "sig" },
            { type: "text", text: '{"tasks":' },
            { type: "text", text: "[]}" },
          ],
          usage: { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 900, cache_creation_input_tokens: 0 },
        }),
      ),
    );
    const client = createAnthropicClient({ apiKey: "k", fetch: impl, maxRetries: 0 });
    const res = await client.generate(request);
    expect(res).toEqual({
      text: '{"tasks":[]}',
      stopReason: "end_turn",
      model: "claude-opus-4-8",
      usage: { inputTokens: 1000, outputTokens: 20 },
    });
  });

  it("surfaces refusals as a stop reason (not an exception)", async () => {
    const { impl } = fakeFetch(jsonResponse(200, message({ content: [], stop_reason: "refusal" })));
    const client = createAnthropicClient({ apiKey: "k", fetch: impl, maxRetries: 0 });
    expect((await client.generate(request)).stopReason).toBe("refusal");
  });

  const apiError = (type: string, msg = "x") => ({ type: "error", error: { type, message: msg } });

  it.each([
    [401, "authentication_error", "config"],
    [403, "permission_error", "config"],
    [404, "not_found_error", "config"],
    [400, "invalid_request_error", "config"],
    [429, "rate_limit_error", "unavailable"],
    [500, "api_error", "unavailable"],
    [529, "overloaded_error", "unavailable"],
  ])("classifies HTTP %i (%s) as %s", async (status, type, kind) => {
    const { impl } = fakeFetch(jsonResponse(status, apiError(type)));
    const client = createAnthropicClient({ apiKey: "k", fetch: impl, maxRetries: 0 });
    const error = await client.generate(request).catch((e) => e);
    expect(error).toBeInstanceOf(LlmError);
    expect(error.kind).toBe(kind);
  });

  it("classifies network failures as unavailable", async () => {
    const impl = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    const client = createAnthropicClient({ apiKey: "k", fetch: impl, maxRetries: 0 });
    await expect(client.generate(request)).rejects.toMatchObject({ kind: "unavailable" });
  });

  it("classifies a caller abort as a timeout", async () => {
    const controller = new AbortController();
    controller.abort();
    const { impl } = fakeFetch(jsonResponse(200, message()));
    const client = createAnthropicClient({ apiKey: "k", fetch: impl, maxRetries: 0 });
    await expect(client.generate({ ...request, signal: controller.signal })).rejects.toMatchObject({ kind: "timeout" });
  });

  it("lets the SDK retry transient failures before succeeding", async () => {
    const { impl, calls } = fakeFetch(
      jsonResponse(529, apiError("overloaded_error"), { "retry-after-ms": "1" }),
      jsonResponse(200, message()),
    );
    const client = createAnthropicClient({ apiKey: "k", fetch: impl, maxRetries: 1 });
    const res = await client.generate(request);
    expect(calls).toHaveLength(2);
    expect(res.stopReason).toBe("end_turn");
  });
});
