import { LIMITS } from "../contract.ts";
import { InvalidModelOutputError, normalizeModelOutput, parseJsonLoosely } from "./normalize.ts";

const ctx = { today: "2026-12-16" };

function task(overrides: Record<string, unknown> = {}) {
  return {
    title: "Review marketing report",
    description: null,
    priority: "medium",
    due_date: null,
    due_phrase: null,
    source_quote: "review the marketing report",
    ...overrides,
  };
}

const run = (tasks: unknown[]) => normalizeModelOutput(JSON.stringify({ tasks }), ctx);

describe("parseJsonLoosely", () => {
  it("parses plain JSON", () => {
    expect(parseJsonLoosely('{"tasks":[]}')).toEqual({ tasks: [] });
  });

  it("recovers JSON from markdown code fences", () => {
    expect(parseJsonLoosely('```json\n{"tasks":[]}\n```')).toEqual({ tasks: [] });
  });

  it("recovers JSON surrounded by prose", () => {
    expect(parseJsonLoosely('Sure! Here you go: {"tasks": []} Hope that helps.')).toEqual({ tasks: [] });
  });

  it.each([
    ["empty", ""],
    ["whitespace", "   \n "],
    ["prose", "I could not find any tasks."],
    ["truncated", '{"tasks": [{"title": "Fix bu'],
  ])("throws InvalidModelOutputError for %s output", (_label, raw) => {
    expect(() => parseJsonLoosely(raw)).toThrow(InvalidModelOutputError);
  });
});

describe("normalizeModelOutput: structure", () => {
  it("returns an empty list (not an error) when the model found no tasks", () => {
    expect(run([])).toEqual({ tasks: [], warnings: [] });
  });

  it("rejects a response with no tasks array", () => {
    expect(() => normalizeModelOutput('{"items": []}', ctx)).toThrow(/tasks/);
    expect(() => normalizeModelOutput('"just a string"', ctx)).toThrow(InvalidModelOutputError);
    expect(() => normalizeModelOutput("null", ctx)).toThrow(InvalidModelOutputError);
  });

  it("accepts a bare array as a courtesy", () => {
    const result = normalizeModelOutput(JSON.stringify([task()]), ctx);
    expect(result.tasks).toHaveLength(1);
  });

  it("throws when every item is unusable, so the caller can retry", () => {
    expect(() => run([{ title: "" }, { foo: 1 }, null])).toThrow(InvalidModelOutputError);
  });

  it("keeps the good items and warns about skipped ones", () => {
    const result = run([task(), { title: "   " }, 42]);
    expect(result.tasks).toHaveLength(1);
    expect(result.warnings).toContain("2 items couldn't be read and were skipped.");
  });
});

describe("normalizeModelOutput: titles and descriptions", () => {
  it("trims, collapses whitespace, strips list markers and trailing periods, capitalises", () => {
    const result = run([task({ title: "  - fix   the auth bug.  " })]);
    expect(result.tasks[0].title).toBe("Fix the auth bug");
  });

  it("truncates overlong titles to the database limit", () => {
    const result = run([task({ title: "a".repeat(500) })]);
    expect(result.tasks[0].title.length).toBe(LIMITS.titleMax);
    expect(result.tasks[0].title.endsWith("…")).toBe(true);
  });

  it("never splits an emoji when truncating", () => {
    const title = run([task({ title: "😀".repeat(300) })]).tasks[0].title;
    expect(Array.from(title)).toHaveLength(LIMITS.titleMax);
    expect(title).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
    expect(title.endsWith("😀…")).toBe(true);
  });

  it("drops descriptions that only repeat the title", () => {
    const result = run([task({ title: "Call Sam", description: "call sam." })]);
    expect(result.tasks[0].description).toBeNull();
  });

  it("converts blank descriptions to null and truncates long ones", () => {
    expect(run([task({ description: "   " })]).tasks[0].description).toBeNull();
    const long = run([task({ description: "x".repeat(5000) })]).tasks[0].description!;
    expect(long.length).toBe(LIMITS.descriptionMax);
  });
});

describe("normalizeModelOutput: priority", () => {
  it.each([
    ["high", "high"],
    ["HIGH", "high"],
    ["urgent", "high"],
    ["critical", "high"],
    ["normal", "medium"],
    ["low", "low"],
  ])("maps %s to %s", (input, expected) => {
    expect(run([task({ priority: input })]).tasks[0].priority).toBe(expected);
  });

  it("defaults unknown priorities to medium with a warning", () => {
    const result = run([task({ priority: "p0-ish" })]);
    expect(result.tasks[0].priority).toBe("medium");
    expect(result.warnings[0]).toMatch(/unclear/);
  });

  it("defaults a missing priority to medium silently", () => {
    const { priority: _omit, ...noPriority } = task();
    const result = run([noPriority]);
    expect(result.tasks[0].priority).toBe("medium");
    expect(result.warnings).toEqual([]);
  });
});

describe("normalizeModelOutput: deadlines", () => {
  it("keeps valid future dates with their phrase", () => {
    const result = run([task({ due_date: "2026-12-18", due_phrase: "by Friday" })]);
    expect(result.tasks[0]).toMatchObject({ due_date: "2026-12-18", due_phrase: "by Friday" });
    expect(result.warnings).toEqual([]);
  });

  it("nulls impossible dates and asks the user to set them", () => {
    const result = run([task({ due_date: "2026-02-30", due_phrase: "end of Feb" })]);
    expect(result.tasks[0].due_date).toBeNull();
    expect(result.tasks[0].due_phrase).toBeNull();
    expect(result.warnings[0]).toMatch(/Couldn't read the deadline "end of Feb"/);
  });

  it("nulls non-ISO date strings", () => {
    const result = run([task({ due_date: "next Friday" })]);
    expect(result.tasks[0].due_date).toBeNull();
    expect(result.warnings).toHaveLength(1);
  });

  it("keeps past dates but warns", () => {
    const result = run([task({ due_date: "2026-12-01" })]);
    expect(result.tasks[0].due_date).toBe("2026-12-01");
    expect(result.warnings[0]).toMatch(/in the past/);
  });

  it("discards implausibly distant dates", () => {
    const result = run([task({ due_date: "2099-01-01" })]);
    expect(result.tasks[0].due_date).toBeNull();
    expect(result.warnings[0]).toMatch(/unlikely deadline/);
  });

  it("clears a dangling due_phrase when there is no date", () => {
    const result = run([task({ due_date: null, due_phrase: "soon" })]);
    expect(result.tasks[0].due_phrase).toBeNull();
  });
});

describe("normalizeModelOutput: duplicates and limits", () => {
  it("merges duplicates, keeping the richest information", () => {
    const result = run([
      task({ title: "Fix the auth bug", priority: "medium" }),
      task({ title: "fix the AUTH bug!", priority: "high", due_date: "2026-12-18", due_phrase: "by Friday" }),
    ]);
    expect(result.tasks).toHaveLength(1);
    expect(result.tasks[0]).toMatchObject({
      title: "Fix the auth bug",
      priority: "high",
      due_date: "2026-12-18",
      due_phrase: "by Friday",
    });
    expect(result.warnings[0]).toMatch(/Merged a duplicate/);
  });

  it(`caps the list at ${LIMITS.extractedTasksMax} tasks`, () => {
    const many = Array.from({ length: 40 }, (_, i) => task({ title: `Task number ${i + 1}` }));
    const result = run(many);
    expect(result.tasks).toHaveLength(LIMITS.extractedTasksMax);
    expect(result.warnings).toContain(`Only the first ${LIMITS.extractedTasksMax} tasks were kept.`);
  });

  it("ignores unexpected extra fields", () => {
    const result = run([task({ assignee: "Peter", confidence: 0.9 })]);
    expect(result.tasks[0]).not.toHaveProperty("assignee");
  });
});
