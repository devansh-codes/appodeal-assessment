import { makeTask } from "@/test/factories";
import { applyPatch } from "./hooks";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));

const NOW = new Date("2026-12-16T12:00:00.000Z");

describe("applyPatch (optimistic updates mirror the server trigger)", () => {
  it("sets completed_at when a task becomes done", () => {
    const next = applyPatch(makeTask(), { status: "done" }, NOW);
    expect(next.status).toBe("done");
    expect(next.completed_at).toBe(NOW.toISOString());
  });

  it("keeps the original completed_at when an already-done task is edited", () => {
    const task = makeTask({ status: "done", completed_at: "2026-12-01T00:00:00.000Z" });
    expect(applyPatch(task, { status: "done", title: "x" }, NOW).completed_at).toBe("2026-12-01T00:00:00.000Z");
  });

  it("clears completed_at when a task is reopened", () => {
    const task = makeTask({ status: "done", completed_at: "2026-12-01T00:00:00.000Z" });
    expect(applyPatch(task, { status: "todo" }, NOW).completed_at).toBeNull();
  });

  it("leaves completed_at alone when status isn't part of the patch", () => {
    const task = makeTask({ status: "done", completed_at: "2026-12-01T00:00:00.000Z" });
    expect(applyPatch(task, { priority: "high" }, NOW).completed_at).toBe("2026-12-01T00:00:00.000Z");
  });

  it("bumps updated_at", () => {
    expect(applyPatch(makeTask(), { title: "New" }, NOW).updated_at).toBe(NOW.toISOString());
  });
});
