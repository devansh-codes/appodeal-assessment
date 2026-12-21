/**
 * Turns raw model output into trustworthy ExtractedTask objects.
 *
 * Structured outputs guarantee the JSON *shape*, but not that the content is
 * sensible: dates can be impossible or in the past, titles can be empty or
 * overlong, tasks can repeat. The same code also has to cope with providers or
 * models that ignore the schema entirely. So every response goes through this:
 *
 *   1. parse         - tolerate code fences and surrounding prose; else fail
 *   2. shape check   - a top-level `tasks` array must exist; else fail
 *   3. per item      - salvage what is usable, drop what isn't, explain why
 *   4. dedupe + cap  - merge repeated tasks, enforce the max count
 *
 * Only structural failures throw (so the caller can retry). Item-level
 * problems become user-visible warnings, so one bad item never discards the
 * good ones.
 */
import { type ExtractedTask, ExtractedTaskSchema, LIMITS, type TaskPriority } from "../contract.ts";
import { daysBetween, isValidIsoDate } from "./dates.ts";

export class InvalidModelOutputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidModelOutputError";
  }
}

export interface NormalizedExtraction {
  tasks: ExtractedTask[];
  warnings: string[];
}

/** Deadlines further out than this are treated as hallucinations. */
const MAX_FUTURE_DAYS = 365 * 5;
const QUOTE_MAX = 300;
const PHRASE_MAX = 100;

// ---------------------------------------------------------------------------
// Step 1: parsing
// ---------------------------------------------------------------------------
export function parseJsonLoosely(raw: string): unknown {
  const text = raw.trim();
  if (!text) throw new InvalidModelOutputError("the response was empty");

  try {
    return JSON.parse(text);
  } catch {
    // Fall through: try to recover JSON wrapped in fences or prose.
  }

  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const candidate = fenced?.[1] ?? sliceOutermostObject(text);
  if (candidate) {
    try {
      return JSON.parse(candidate);
    } catch {
      // fall through
    }
  }
  throw new InvalidModelOutputError("the response was not valid JSON");
}

function sliceOutermostObject(text: string): string | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  return start >= 0 && end > start ? text.slice(start, end + 1) : null;
}

// ---------------------------------------------------------------------------
// Step 3 helpers
// ---------------------------------------------------------------------------
function cleanText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/\s+/g, " ").trim();
  return cleaned.length > 0 ? cleaned : null;
}

/** Truncates by code point, so an emoji or other astral character is never split in half. */
function truncate(value: string, max: number): string {
  const chars = Array.from(value);
  return chars.length <= max
    ? value
    : `${chars
        .slice(0, max - 1)
        .join("")
        .trimEnd()}…`;
}

function cleanTitle(value: unknown): string | null {
  const text = cleanText(value);
  if (!text) return null;
  // Drop a trailing period and leading list markers ("- ", "1. ", "• ").
  const stripped = text
    .replace(/^(?:[-*•]|\d+[.)])\s+/, "")
    .replace(/\.$/, "")
    .trim();
  if (!stripped) return null;
  return truncate(stripped.charAt(0).toUpperCase() + stripped.slice(1), LIMITS.titleMax);
}

function cleanDescription(value: unknown, title: string): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!text) return null;
  if (text.toLowerCase().replace(/\.$/, "") === title.toLowerCase()) return null;
  return truncate(text, LIMITS.descriptionMax);
}

function cleanPriority(value: unknown): { priority: TaskPriority; recognised: boolean } {
  const v = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (v === "low" || v === "medium" || v === "high") return { priority: v, recognised: true };
  if (v === "urgent" || v === "critical" || v === "highest") return { priority: "high", recognised: true };
  if (v === "normal") return { priority: "medium", recognised: true };
  return { priority: "medium", recognised: false };
}

/** Dedupe key: case-, punctuation- and whitespace-insensitive title. */
function titleKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

const PRIORITY_RANK: Record<TaskPriority, number> = { low: 0, medium: 1, high: 2 };

// ---------------------------------------------------------------------------
// Main entry point
// ---------------------------------------------------------------------------
export function normalizeModelOutput(raw: string, ctx: { today: string }): NormalizedExtraction {
  const parsed = parseJsonLoosely(raw);

  const items = extractItems(parsed);
  const warnings: string[] = [];
  const tasks: ExtractedTask[] = [];
  const indexByKey = new Map<string, number>();
  let dropped = 0;

  for (const item of items) {
    if (typeof item !== "object" || item === null) {
      dropped++;
      continue;
    }
    const rec = item as Record<string, unknown>;

    const title = cleanTitle(rec.title);
    if (!title) {
      dropped++;
      continue;
    }

    const { priority, recognised } = cleanPriority(rec.priority);
    if (!recognised && rec.priority != null) {
      warnings.push(`Priority for "${title}" was unclear, so it was set to medium.`);
    }

    let dueDate: string | null = null;
    let duePhrase = cleanText(rec.due_phrase);
    const rawDue = cleanText(rec.due_date);
    if (rawDue) {
      if (!isValidIsoDate(rawDue)) {
        warnings.push(`Couldn't read the deadline "${duePhrase ?? rawDue}" for "${title}". Please set it manually.`);
      } else {
        const offset = daysBetween(ctx.today, rawDue);
        if (offset > MAX_FUTURE_DAYS) {
          warnings.push(`Ignored an unlikely deadline (${rawDue}) for "${title}".`);
        } else {
          dueDate = rawDue;
          if (offset < 0) warnings.push(`The deadline for "${title}" (${rawDue}) is in the past.`);
        }
      }
    }
    if (!dueDate) duePhrase = null;

    const candidate: ExtractedTask = {
      title,
      description: cleanDescription(rec.description, title),
      priority,
      due_date: dueDate,
      due_phrase: duePhrase ? truncate(duePhrase, PHRASE_MAX) : null,
      source_quote: (() => {
        const q = cleanText(rec.source_quote);
        return q ? truncate(q, QUOTE_MAX) : null;
      })(),
    };

    // Merge duplicates: keep the first occurrence, enriched with any detail the
    // repeat adds (higher priority, a deadline, a description).
    const key = titleKey(title);
    const existingIndex = indexByKey.get(key);
    if (existingIndex !== undefined) {
      const existing = tasks[existingIndex];
      tasks[existingIndex] = {
        ...existing,
        priority:
          PRIORITY_RANK[candidate.priority] > PRIORITY_RANK[existing.priority] ? candidate.priority : existing.priority,
        due_date: existing.due_date ?? candidate.due_date,
        due_phrase: existing.due_date ? existing.due_phrase : candidate.due_phrase,
        description: existing.description ?? candidate.description,
      };
      warnings.push(`Merged a duplicate of "${existing.title}".`);
      continue;
    }

    indexByKey.set(key, tasks.length);
    tasks.push(candidate);
  }

  if (items.length > 0 && tasks.length === 0) {
    throw new InvalidModelOutputError("none of the returned tasks had a usable title");
  }
  if (dropped > 0) {
    warnings.push(
      `${dropped} item${dropped === 1 ? "" : "s"} couldn't be read and ${dropped === 1 ? "was" : "were"} skipped.`,
    );
  }
  if (tasks.length > LIMITS.extractedTasksMax) {
    warnings.push(`Only the first ${LIMITS.extractedTasksMax} tasks were kept.`);
    tasks.length = LIMITS.extractedTasksMax;
  }

  // Final guarantee: everything we return satisfies the public contract.
  for (const task of tasks) ExtractedTaskSchema.parse(task);

  return { tasks, warnings };
}

function extractItems(parsed: unknown): unknown[] {
  // Accept a bare array as a courtesy; the schema asks for { tasks: [...] }.
  if (Array.isArray(parsed)) return parsed;
  if (typeof parsed === "object" && parsed !== null) {
    const tasks = (parsed as Record<string, unknown>).tasks;
    if (Array.isArray(tasks)) return tasks;
  }
  throw new InvalidModelOutputError('the response did not contain a "tasks" array');
}
