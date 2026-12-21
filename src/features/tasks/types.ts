import type { TaskPriority, TaskStatus } from "@contract";

/** A row of public.tasks as returned by the API. */
export interface Task {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  /** YYYY-MM-DD in the user's calendar, or null. */
  due_date: string | null;
  completed_at: string | null;
  source: "manual" | "ai";
  extraction_id: string | null;
  created_at: string;
  updated_at: string;
}

/** Fields a user can set when creating a task (mirrors the column grants). */
export interface TaskInput {
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  due_date: string | null;
}

/** Fields a user can change on an existing task. */
export type TaskPatch = Partial<TaskInput>;

export const STATUS_LABELS: Record<TaskStatus, string> = {
  todo: "To do",
  in_progress: "In progress",
  done: "Done",
};

export const PRIORITY_LABELS: Record<TaskPriority, string> = {
  high: "High",
  medium: "Medium",
  low: "Low",
};
