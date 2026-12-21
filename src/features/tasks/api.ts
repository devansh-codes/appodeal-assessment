/**
 * Task repository: the only module that talks to the tasks table.
 *
 * No query filters by user_id. Row Level Security does that on the server,
 * so a client bug can't leak or touch another user's data. Explicit column
 * lists keep inserts and updates within the column-level grants.
 */
import type { ExtractedTask } from "@contract";
import { toDatabaseError } from "@/lib/errors";
import { supabase } from "@/lib/supabase";
import type { Task, TaskInput, TaskPatch } from "./types";

const COLUMNS =
  "id, user_id, title, description, status, priority, due_date, completed_at, source, extraction_id, created_at, updated_at";

export async function listTasks(): Promise<Task[]> {
  const { data, error } = await supabase
    .from("tasks")
    .select(COLUMNS)
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) throw toDatabaseError(error);
  return data as Task[];
}

export async function getTask(id: string): Promise<Task> {
  const { data, error } = await supabase.from("tasks").select(COLUMNS).eq("id", id).single();
  if (error) throw toDatabaseError(error);
  return data as Task;
}

export async function createTask(input: TaskInput): Promise<Task> {
  const { data, error } = await supabase
    .from("tasks")
    .insert({
      title: input.title,
      description: input.description,
      status: input.status,
      priority: input.priority,
      due_date: input.due_date,
    })
    .select(COLUMNS)
    .single();
  if (error) throw toDatabaseError(error);
  return data as Task;
}

export type DraftToSave = Pick<ExtractedTask, "title" | "description" | "priority" | "due_date">;

/**
 * Saves reviewed AI drafts in a single INSERT statement, so it is atomic:
 * either all tasks are saved or none are.
 */
export async function createTasksFromExtraction(extractionId: string, drafts: DraftToSave[]): Promise<Task[]> {
  if (drafts.length === 0) return [];
  const { data, error } = await supabase
    .from("tasks")
    .insert(
      drafts.map((d) => ({
        title: d.title,
        description: d.description,
        priority: d.priority,
        due_date: d.due_date,
        status: "todo" as const,
        source: "ai" as const,
        extraction_id: extractionId,
      })),
    )
    .select(COLUMNS);
  if (error) throw toDatabaseError(error);
  return data as Task[];
}

export async function updateTask(id: string, patch: TaskPatch): Promise<Task> {
  const { data, error } = await supabase.from("tasks").update(patch).eq("id", id).select(COLUMNS).single();
  if (error) throw toDatabaseError(error);
  return data as Task;
}

export async function deleteTask(id: string): Promise<void> {
  const { error } = await supabase.from("tasks").delete().eq("id", id);
  if (error) throw toDatabaseError(error);
}
