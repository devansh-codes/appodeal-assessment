import { LlmError } from "../llm/types.ts";
import { FakeLlm, tasksJson } from "../testing/fake-llm.ts";
import { ExtractionError, extractTasks } from "./extract.ts";

const input = {
  text: "Tomorrow I need to review the marketing report and fix the auth bug by Friday.",
  timezone: "Europe/Kyiv",
  now: new Date("2026-12-16T09:00:00Z"),
};

const validTask = {
  title: "Review marketing report",
  description: null,
  priority: "medium",
  due_date: "2026-12-17",
  due_phrase: "Tomorrow",
  source_quote: "Tomorrow I need to review the marketing report",
};

describe("extractTasks", () => {
  it("returns validated tasks on the happy path", async () => {
    const llm = new FakeLlm({ text: tasksJson([validTask]), model: "claude-test" });
    const result = await extractTasks(input, llm);

    expect(result.tasks).toEqual([validTask]);
    expect(result.referenceDate).toBe("2026-12-16");
    expect(result.model).toBe("claude-test");
    expect(result.attempts).toBe(1);
    expect(result.usage).toEqual({ inputTokens: 100, outputTokens: 50 });
  });

  it("sends the static system prompt, the JSON schema and the dated user message", async () => {
    const llm = new FakeLlm({ text: tasksJson([]) });
    await extractTasks(input, llm);
    const [req] = llm.requests;
    expect(req.system).toMatch(/turn messy, free-form notes/);
    expect(req.jsonSchema).toHaveProperty("properties.tasks");
    expect(req.user).toContain("Today is Wednesday, 2026-12-16");
    expect(req.user).toContain(input.text);
  });

  it("resolves 'today' in the user's time zone, not the server's", async () => {
    const llm = new FakeLlm({ text: tasksJson([]) });
    // 23:30 UTC on the 16th is already the 17th in Tokyo.
    const result = await extractTasks({ ...input, timezone: "Asia/Tokyo", now: new Date("2026-12-16T23:30:00Z") }, llm);
    expect(result.referenceDate).toBe("2026-12-17");
  });

  it("repairs an invalid response with a second attempt that explains the problem", async () => {
    const llm = new FakeLlm({ text: "Sorry, here are your tasks: review report" }, { text: tasksJson([validTask]) });
    const result = await extractTasks(input, llm);

    expect(result.attempts).toBe(2);
    expect(result.tasks).toHaveLength(1);
    expect(llm.requests[1].user).toContain("<previous_output>");
    expect(llm.requests[1].user).toContain("not valid JSON");
    expect(result.usage).toEqual({ inputTokens: 200, outputTokens: 100 });
  });

  it("treats a truncated (max_tokens) response as invalid and retries", async () => {
    const llm = new FakeLlm(
      { text: '{"tasks": [{"title": "Rev', stopReason: "max_tokens" },
      { text: tasksJson([validTask]) },
    );
    const result = await extractTasks(input, llm);
    expect(result.attempts).toBe(2);
    expect(llm.requests[1].user).toContain("cut off");
  });

  it("fails with AI_INVALID_RESPONSE after the repair attempt also fails", async () => {
    const llm = new FakeLlm({ text: "nope" }, { text: '{"wrong": true}' });
    await expect(extractTasks(input, llm)).rejects.toMatchObject({
      name: "ExtractionError",
      code: "AI_INVALID_RESPONSE",
      usage: { inputTokens: 200, outputTokens: 100 },
    });
    expect(llm.requests).toHaveLength(2);
  });

  it("fails fast with AI_REFUSED on a refusal (no pointless retry)", async () => {
    const llm = new FakeLlm({ text: "", stopReason: "refusal" });
    await expect(extractTasks(input, llm)).rejects.toMatchObject({ code: "AI_REFUSED" });
    expect(llm.requests).toHaveLength(1);
  });

  it.each([
    ["timeout", "AI_TIMEOUT"],
    ["unavailable", "AI_UNAVAILABLE"],
    ["config", "AI_UNAVAILABLE"],
  ] as const)("maps provider %s errors to %s", async (kind, code) => {
    const llm = new FakeLlm(new LlmError(kind, "boom"));
    const error = await extractTasks(input, llm).catch((e) => e);
    expect(error).toBeInstanceOf(ExtractionError);
    expect(error.code).toBe(code);
  });

  it("maps unknown errors to AI_UNAVAILABLE", async () => {
    const llm = new FakeLlm(new TypeError("socket hang up"));
    await expect(extractTasks(input, llm)).rejects.toMatchObject({ code: "AI_UNAVAILABLE" });
  });

  it("passes the abort signal through to the provider", async () => {
    const controller = new AbortController();
    const llm = new FakeLlm({ text: tasksJson([]) });
    await extractTasks({ ...input, signal: controller.signal }, llm);
    expect(llm.requests[0].signal).toBe(controller.signal);
  });
});
