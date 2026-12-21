import type { Task } from "@/features/tasks/types";

let n = 0;

export function makeTask(overrides: Partial<Task> = {}): Task {
  n += 1;
  return {
    id: `task-${n}`,
    user_id: "user-1",
    title: `Task ${n}`,
    description: null,
    status: "todo",
    priority: "medium",
    due_date: null,
    completed_at: null,
    source: "manual",
    extraction_id: null,
    created_at: `2026-12-${String(10 + (n % 5)).padStart(2, "0")}T10:00:00.000Z`,
    updated_at: "2026-12-15T10:00:00.000Z",
    ...overrides,
  };
}
