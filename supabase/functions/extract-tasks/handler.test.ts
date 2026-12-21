import { ApiErrorBodySchema, ExtractTasksResponseSchema } from "../_shared/contract.ts";
import { LlmError } from "../_shared/llm/types.ts";
import { FakeLlm, tasksJson } from "../_shared/testing/fake-llm.ts";
import { createHandler, type ExtractionOutcome, type ExtractionStore, type HandlerDeps } from "./handler.ts";

const EXTRACTION_ID = "4b0b7c56-7a0c-4c83-9f3e-2f5f4f0f6c11";
const TOKEN = "Bearer valid-user-token";

const validTask = {
  title: "Fix authentication bug",
  description: null,
  priority: "high",
  due_date: "2026-12-18",
  due_phrase: "by Friday",
  source_quote: "fix the authentication bug by Friday",
};

class FakeStore implements ExtractionStore {
  reserved: number[] = [];
  completed: Array<{ id: string; outcome: ExtractionOutcome }> = [];
  constructor(
    private readonly options: { rateLimited?: number; reserveThrows?: boolean; completeThrows?: boolean } = {},
  ) {}
  async reserve(inputChars: number) {
    if (this.options.reserveThrows) throw new Error("db down");
    this.reserved.push(inputChars);
    return this.options.rateLimited
      ? ({ ok: false, retryAfterSeconds: this.options.rateLimited } as const)
      : ({ ok: true, extractionId: EXTRACTION_ID } as const);
  }
  async complete(id: string, outcome: ExtractionOutcome) {
    if (this.options.completeThrows) throw new Error("db down");
    this.completed.push({ id, outcome });
  }
}

function setup(overrides: Partial<HandlerDeps> & { store?: FakeStore } = {}) {
  const store = overrides.store ?? new FakeStore();
  const llm = overrides.llm ?? new FakeLlm({ text: tasksJson([validTask]), model: "claude-test" });
  const logs: Array<{ level: string; event: string; fields?: Record<string, unknown> }> = [];
  const handler = createHandler({
    authenticate: async (auth) => (auth === TOKEN ? { userId: "user-1", store } : null),
    now: () => new Date("2026-12-16T09:00:00Z"),
    logger: {
      info: (event, fields) => logs.push({ level: "info", event, fields }),
      error: (event, fields) => logs.push({ level: "error", event, fields }),
    },
    ...overrides,
    llm,
  });
  return { handler, store, llm, logs };
}

function post(body: unknown, headers: Record<string, string> = { Authorization: TOKEN }) {
  return new Request("http://localhost/extract-tasks", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const validBody = { text: "Fix the authentication bug by Friday, it's top priority.", timezone: "Europe/Kyiv" };

async function errorOf(res: Response) {
  return ApiErrorBodySchema.parse(await res.json()).error;
}

describe("extract-tasks handler: happy path", () => {
  it("returns contract-valid tasks and records a successful extraction", async () => {
    const { handler, store } = setup();
    const res = await handler(post(validBody));

    expect(res.status).toBe(200);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
    const body = ExtractTasksResponseSchema.parse(await res.json());
    expect(body).toEqual({
      extraction_id: EXTRACTION_ID,
      tasks: [validTask],
      warnings: [],
      reference_date: "2026-12-16",
    });

    expect(store.reserved).toEqual([validBody.text.length]);
    expect(store.completed).toHaveLength(1);
    expect(store.completed[0].outcome).toMatchObject({
      succeeded: true,
      model: "claude-test",
      taskCount: 1,
      inputTokens: 100,
      outputTokens: 50,
    });
  });

  it("trims the text before measuring and extracting", async () => {
    const { handler, store, llm } = setup();
    await handler(post({ ...validBody, text: `   ${validBody.text}   ` }));
    expect(store.reserved).toEqual([validBody.text.length]);
    expect((llm as FakeLlm).requests[0].user).toContain(`<user_text>\n${validBody.text}\n</user_text>`);
  });

  it("never logs the user's text", async () => {
    const { handler, logs } = setup();
    await handler(post(validBody));
    expect(JSON.stringify(logs)).not.toContain("authentication bug");
    expect(logs.find((l) => l.event === "extraction_succeeded")).toBeDefined();
  });
});

describe("extract-tasks handler: protocol", () => {
  it("answers CORS preflight", async () => {
    const { handler } = setup();
    const res = await handler(new Request("http://localhost/extract-tasks", { method: "OPTIONS" }));
    expect(res.status).toBe(204);
    expect(res.headers.get("Access-Control-Allow-Headers")).toContain("authorization");
  });

  it("rejects non-POST methods with 405", async () => {
    const { handler } = setup();
    const res = await handler(new Request("http://localhost/extract-tasks", { method: "GET" }));
    expect(res.status).toBe(405);
    expect((await errorOf(res)).code).toBe("METHOD_NOT_ALLOWED");
  });
});

describe("extract-tasks handler: authentication", () => {
  it.each([
    ["missing header", {}],
    ["invalid token", { Authorization: "Bearer forged" }],
  ])("returns 401 for %s and does no work", async (_label, headers) => {
    const { handler, store, llm } = setup();
    const res = await handler(post(validBody, headers as Record<string, string>));
    expect(res.status).toBe(401);
    expect((await errorOf(res)).code).toBe("UNAUTHORIZED");
    expect(store.reserved).toHaveLength(0);
    expect((llm as FakeLlm).requests).toHaveLength(0);
  });

  it("returns 500 if the auth backend itself fails", async () => {
    const { handler } = setup({
      authenticate: async () => {
        throw new Error("auth service down");
      },
    });
    const res = await handler(post(validBody));
    expect(res.status).toBe(500);
    expect((await errorOf(res)).code).toBe("INTERNAL");
  });
});

describe("extract-tasks handler: validation", () => {
  it.each([
    ["malformed JSON", "{not json", "body must be valid JSON"],
    ["missing text", { timezone: "UTC" }, ""],
    ["text too short", { text: " a ", timezone: "UTC" }, "a bit more text"],
    ["text too long", { text: "x".repeat(8001), timezone: "UTC" }, "at most 8000"],
    ["wrong types", { text: 42, timezone: "UTC" }, ""],
    ["missing timezone", { text: "Fix the bug" }, ""],
    ["unknown timezone", { text: "Fix the bug", timezone: "Mars/Base" }, "time zone"],
    ["an oversized body", { text: "Fix the bug", timezone: "UTC", padding: "x".repeat(70_000) }, "too large"],
  ])("returns 400 INVALID_REQUEST for %s", async (_label, body, messagePart) => {
    const { handler, store } = setup();
    const res = await handler(post(body));
    expect(res.status).toBe(400);
    const error = await errorOf(res);
    expect(error.code).toBe("INVALID_REQUEST");
    expect(error.retryable).toBe(false);
    expect(error.message.toLowerCase()).toContain(messagePart.toLowerCase());
    expect(store.reserved).toHaveLength(0);
  });

  it("returns field-level details", async () => {
    const { handler } = setup();
    const res = await handler(post({ text: "", timezone: "UTC" }));
    expect((await errorOf(res)).details).toHaveProperty("text");
  });
});

describe("extract-tasks handler: rate limiting", () => {
  it("returns 429 with Retry-After and skips the LLM", async () => {
    const { handler, llm } = setup({ store: new FakeStore({ rateLimited: 600 }) });
    const res = await handler(post(validBody));
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("600");
    const error = await errorOf(res);
    expect(error).toMatchObject({ code: "RATE_LIMITED", retryable: true, retry_after_seconds: 600 });
    expect(error.message).toContain("10 minutes");
    expect((llm as FakeLlm).requests).toHaveLength(0);
  });

  it("returns 500 if the quota check fails", async () => {
    const { handler } = setup({ store: new FakeStore({ reserveThrows: true }) });
    const res = await handler(post(validBody));
    expect(res.status).toBe(500);
  });
});

describe("extract-tasks handler: AI failures", () => {
  it.each([
    ["an invalid response twice", [{ text: "garbage" }, { text: "still garbage" }], 502, "AI_INVALID_RESPONSE", true],
    ["a refusal", [{ text: "", stopReason: "refusal" as const }], 422, "AI_REFUSED", false],
    ["a provider timeout", [new LlmError("timeout", "slow")], 504, "AI_TIMEOUT", true],
    ["a provider outage", [new LlmError("unavailable", "down")], 503, "AI_UNAVAILABLE", true],
    ["a misconfiguration", [new LlmError("config", "bad key")], 503, "AI_UNAVAILABLE", true],
  ])("maps %s to %i %s and records the failure", async (_label, steps, status, code, retryable) => {
    const { handler, store } = setup({ llm: new FakeLlm(...steps) });
    const res = await handler(post(validBody));
    expect(res.status).toBe(status);
    const error = await errorOf(res);
    expect(error.code).toBe(code);
    expect(error.retryable).toBe(retryable);
    expect(store.completed[0].outcome).toMatchObject({ succeeded: false, errorCode: code });
  });

  it("does not leak internal error details to the client", async () => {
    const { handler } = setup({ llm: new FakeLlm(new LlmError("config", "invalid x-api-key sk-ant-123")) });
    const res = await handler(post(validBody));
    expect(JSON.stringify(await res.json())).not.toContain("sk-ant");
  });

  it("aborts the AI call when the time budget runs out", async () => {
    const llm = new FakeLlm(
      (req) =>
        new Promise((_resolve, reject) => {
          req.signal?.addEventListener("abort", () => reject(new LlmError("timeout", "aborted")));
        }),
    );
    const { handler } = setup({ llm, extractionTimeoutMs: 20 });
    const res = await handler(post(validBody));
    expect(res.status).toBe(504);
  });

  it("still answers the user if recording the outcome fails", async () => {
    const { handler, logs } = setup({ store: new FakeStore({ completeThrows: true }) });
    const res = await handler(post(validBody));
    expect(res.status).toBe(200);
    expect(logs.some((l) => l.event === "extraction_record_failed")).toBe(true);
  });

  it("returns an empty list (200) when the text has no tasks", async () => {
    const { handler } = setup({ llm: new FakeLlm({ text: tasksJson([]) }) });
    const res = await handler(post({ text: "What a lovely day it was.", timezone: "UTC" }));
    expect(res.status).toBe(200);
    expect((await res.json()).tasks).toEqual([]);
  });
});
