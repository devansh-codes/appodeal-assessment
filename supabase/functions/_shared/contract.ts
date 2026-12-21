/**
 * The contract between the mobile app and the `extract-tasks` Edge Function.
 *
 * This file is imported by both runtimes (Deno on the server, Hermes in the
 * app), so it must stay dependency-free apart from `zod`. It is the single
 * source of truth for the enums, limits, payload shapes and error codes on
 * both sides of the wire.
 */
import { z } from "zod";

// ---------------------------------------------------------------------------
// Domain enums (mirror the Postgres enums in the initial migration)
// ---------------------------------------------------------------------------
export const TASK_STATUSES = ["todo", "in_progress", "done"] as const;
export const TASK_PRIORITIES = ["low", "medium", "high"] as const;

export const TaskStatusSchema = z.enum(TASK_STATUSES);
export const TaskPrioritySchema = z.enum(TASK_PRIORITIES);
export type TaskStatus = z.infer<typeof TaskStatusSchema>;
export type TaskPriority = z.infer<typeof TaskPrioritySchema>;

// ---------------------------------------------------------------------------
// Limits (mirror the CHECK constraints in the database)
// ---------------------------------------------------------------------------
export const LIMITS = {
  titleMax: 200,
  descriptionMax: 2000,
  extractionInputMin: 3,
  extractionInputMax: 8000,
  extractedTasksMax: 25,
} as const;

/** Calendar date in `YYYY-MM-DD` form that is also a real date (no 2026-02-30). */
export const IsoDateSchema = z.iso.date();

// ---------------------------------------------------------------------------
// Request
// ---------------------------------------------------------------------------
export const ExtractTasksRequestSchema = z.object({
  text: z
    .string()
    .trim()
    .min(LIMITS.extractionInputMin, "Please enter a bit more text.")
    .max(LIMITS.extractionInputMax, `Text must be at most ${LIMITS.extractionInputMax} characters.`),
  /** IANA time zone of the user's device, e.g. "Europe/Kyiv". Used to resolve "tomorrow". */
  timezone: z.string().min(1).max(64),
});
export type ExtractTasksRequest = z.infer<typeof ExtractTasksRequestSchema>;

// ---------------------------------------------------------------------------
// Response
// ---------------------------------------------------------------------------
export const ExtractedTaskSchema = z.object({
  title: z.string().min(1).max(LIMITS.titleMax),
  description: z.string().max(LIMITS.descriptionMax).nullable(),
  priority: TaskPrioritySchema,
  due_date: IsoDateSchema.nullable(),
  /** The phrase the deadline was resolved from, e.g. "by Friday". Shown in review UI. */
  due_phrase: z.string().max(100).nullable(),
  /** Short excerpt of the input the task came from (traceability for the reviewer). */
  source_quote: z.string().max(300).nullable(),
});
export type ExtractedTask = z.infer<typeof ExtractedTaskSchema>;

export const ExtractTasksResponseSchema = z.object({
  extraction_id: z.uuid(),
  tasks: z.array(ExtractedTaskSchema).max(LIMITS.extractedTasksMax),
  /** Non-fatal issues the user should know about while reviewing. */
  warnings: z.array(z.string()),
  /** The date "today" was resolved to, in the user's time zone. */
  reference_date: IsoDateSchema,
});
export type ExtractTasksResponse = z.infer<typeof ExtractTasksResponseSchema>;

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------
export const API_ERROR_CODES = [
  "UNAUTHORIZED",
  "METHOD_NOT_ALLOWED",
  "INVALID_REQUEST",
  "RATE_LIMITED",
  "AI_TIMEOUT",
  "AI_UNAVAILABLE",
  "AI_INVALID_RESPONSE",
  "AI_REFUSED",
  "INTERNAL",
] as const;
export const ApiErrorCodeSchema = z.enum(API_ERROR_CODES);
export type ApiErrorCode = z.infer<typeof ApiErrorCodeSchema>;

export const ApiErrorBodySchema = z.object({
  error: z.object({
    code: ApiErrorCodeSchema,
    message: z.string(),
    /** Whether retrying the same request may succeed. */
    retryable: z.boolean(),
    /** Seconds until a retry is allowed (rate limiting). */
    retry_after_seconds: z.number().int().positive().optional(),
    /** Field-level validation messages for INVALID_REQUEST. */
    details: z.record(z.string(), z.string()).optional(),
  }),
});
export type ApiErrorBody = z.infer<typeof ApiErrorBodySchema>;
