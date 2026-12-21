import { TaskFormSchema, toTaskInput } from "./validation";

const valid = { title: "Write report", description: "", status: "todo", priority: "high", due_date: null };

describe("TaskFormSchema", () => {
  it("accepts valid input and trims text", () => {
    const parsed = TaskFormSchema.parse({ ...valid, title: "  Write report  ", description: "  notes " });
    expect(parsed.title).toBe("Write report");
    expect(parsed.description).toBe("notes");
  });

  it.each([
    ["empty title", { title: "" }, "Give the task a title."],
    ["whitespace title", { title: "   " }, "Give the task a title."],
    ["long title", { title: "x".repeat(201) }, "under 200"],
    ["long description", { description: "x".repeat(2001) }, "under 2000"],
    ["bad date", { due_date: "2026-02-30" }, ""],
    ["bad priority", { priority: "urgent" }, ""],
    ["bad status", { status: "archived" }, ""],
  ])("rejects %s", (_label, overrides, message) => {
    const result = TaskFormSchema.safeParse({ ...valid, ...overrides });
    expect(result.success).toBe(false);
    if (message) expect(result.error?.issues[0].message).toContain(message);
  });
});

describe("toTaskInput", () => {
  it("turns a blank description into null", () => {
    expect(toTaskInput(TaskFormSchema.parse(valid)).description).toBeNull();
  });
  it("keeps all fields", () => {
    const input = toTaskInput(TaskFormSchema.parse({ ...valid, description: "d", due_date: "2026-12-20" }));
    expect(input).toEqual({
      title: "Write report",
      description: "d",
      status: "todo",
      priority: "high",
      due_date: "2026-12-20",
    });
  });
});
