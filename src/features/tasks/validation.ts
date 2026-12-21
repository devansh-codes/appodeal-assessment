import { LIMITS, TaskPrioritySchema, TaskStatusSchema } from "@contract";
import { z } from "zod";
import type { TaskInput } from "./types";

/** Form schema: mirrors the database constraints so users get errors before a round trip. */
export const TaskFormSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Give the task a title.")
    .max(LIMITS.titleMax, `Keep the title under ${LIMITS.titleMax} characters.`),
  description: z
    .string()
    .trim()
    .max(LIMITS.descriptionMax, `Keep the description under ${LIMITS.descriptionMax} characters.`),
  status: TaskStatusSchema,
  priority: TaskPrioritySchema,
  due_date: z.iso.date().nullable(),
});

export type TaskFormValues = z.input<typeof TaskFormSchema>;
export type TaskFormOutput = z.output<typeof TaskFormSchema>;

export const EMPTY_TASK_FORM: TaskFormValues = {
  title: "",
  description: "",
  status: "todo",
  priority: "medium",
  due_date: null,
};

/** Converts validated form values to the API shape (blank description becomes null). */
export function toTaskInput(values: TaskFormOutput): TaskInput {
  return {
    title: values.title,
    description: values.description.length > 0 ? values.description : null,
    status: values.status,
    priority: values.priority,
    due_date: values.due_date,
  };
}
