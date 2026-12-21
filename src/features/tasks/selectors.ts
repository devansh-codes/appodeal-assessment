/**
 * Pure functions that turn the flat task list into what the list screen
 * shows. Kept free of React so they are trivial to unit-test.
 */
import type { TaskPriority } from "@contract";
import type { Task } from "./types";

export type TaskFilter = "active" | "completed" | "all";

export type SectionKey = "overdue" | "today" | "upcoming" | "someday" | "completed";

export interface TaskSection {
  key: SectionKey;
  title: string;
  data: Task[];
}

const PRIORITY_WEIGHT: Record<TaskPriority, number> = { high: 0, medium: 1, low: 2 };

const SECTION_TITLES: Record<SectionKey, string> = {
  overdue: "Overdue",
  today: "Today",
  upcoming: "Upcoming",
  someday: "No due date",
  completed: "Completed",
};

export const isDone = (task: Task) => task.status === "done";

/** Open tasks: earliest deadline first (undated last), then priority, then newest. */
export function compareOpenTasks(a: Task, b: Task): number {
  if (a.due_date !== b.due_date) {
    if (a.due_date === null) return 1;
    if (b.due_date === null) return -1;
    return a.due_date < b.due_date ? -1 : 1;
  }
  const byPriority = PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority];
  if (byPriority !== 0) return byPriority;
  return b.created_at.localeCompare(a.created_at);
}

/** Completed tasks: most recently completed first. */
export function compareCompletedTasks(a: Task, b: Task): number {
  return (b.completed_at ?? b.updated_at).localeCompare(a.completed_at ?? a.updated_at);
}

export function sectionKeyFor(task: Task, today: string): SectionKey {
  if (isDone(task)) return "completed";
  if (!task.due_date) return "someday";
  if (task.due_date < today) return "overdue";
  if (task.due_date === today) return "today";
  return "upcoming";
}

export function groupTasks(tasks: Task[], filter: TaskFilter, today: string): TaskSection[] {
  const visible = tasks.filter((t) => (filter === "all" ? true : filter === "completed" ? isDone(t) : !isDone(t)));
  const buckets = new Map<SectionKey, Task[]>();
  for (const task of visible) {
    const key = sectionKeyFor(task, today);
    const bucket = buckets.get(key);
    if (bucket) bucket.push(task);
    else buckets.set(key, [task]);
  }
  const order: SectionKey[] = ["overdue", "today", "upcoming", "someday", "completed"];
  return order
    .filter((key) => buckets.has(key))
    .map((key) => ({
      key,
      title: SECTION_TITLES[key],
      data: buckets.get(key)!.sort(key === "completed" ? compareCompletedTasks : compareOpenTasks),
    }));
}

export function countTasks(tasks: Task[], today: string) {
  let active = 0;
  let completed = 0;
  let overdue = 0;
  let dueToday = 0;
  for (const t of tasks) {
    if (isDone(t)) completed++;
    else {
      active++;
      if (t.due_date && t.due_date < today) overdue++;
      if (t.due_date === today) dueToday++;
    }
  }
  return { active, completed, overdue, dueToday, all: tasks.length };
}
