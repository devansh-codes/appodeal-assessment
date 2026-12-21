/**
 * State for the review step: the AI's suggestions as editable drafts.
 * A plain reducer, so every transition is unit-testable without React.
 */
import { type ExtractedTask, type ExtractTasksResponse, LIMITS, type TaskPriority } from "@contract";

export interface DraftTask {
  key: string;
  included: boolean;
  title: string;
  description: string;
  priority: TaskPriority;
  due_date: string | null;
  due_phrase: string | null;
  source_quote: string | null;
}

export interface DraftState {
  extractionId: string | null;
  referenceDate: string | null;
  warnings: string[];
  drafts: DraftTask[];
}

export type DraftAction =
  | { type: "load"; response: ExtractTasksResponse }
  | { type: "update"; key: string; patch: Partial<Omit<DraftTask, "key">> }
  | { type: "toggle"; key: string }
  | { type: "remove"; key: string }
  | { type: "add" }
  | { type: "dismissWarnings" }
  | { type: "clear" };

export const initialDraftState: DraftState = { extractionId: null, referenceDate: null, warnings: [], drafts: [] };

let counter = 0;
const nextKey = () => `draft-${Date.now().toString(36)}-${(counter++).toString(36)}`;

export function toDraft(task: ExtractedTask): DraftTask {
  return {
    key: nextKey(),
    included: true,
    title: task.title,
    description: task.description ?? "",
    priority: task.priority,
    due_date: task.due_date,
    due_phrase: task.due_phrase,
    source_quote: task.source_quote,
  };
}

export function draftReducer(state: DraftState, action: DraftAction): DraftState {
  switch (action.type) {
    case "load":
      return {
        extractionId: action.response.extraction_id,
        referenceDate: action.response.reference_date,
        warnings: action.response.warnings,
        drafts: action.response.tasks.map(toDraft),
      };
    case "update":
      return {
        ...state,
        drafts: state.drafts.map((d) => {
          if (d.key !== action.key) return d;
          const next = { ...d, ...action.patch };
          // A manually changed date no longer comes from the original phrase.
          if ("due_date" in action.patch && action.patch.due_date !== d.due_date) next.due_phrase = null;
          return next;
        }),
      };
    case "toggle":
      return {
        ...state,
        drafts: state.drafts.map((d) => (d.key === action.key ? { ...d, included: !d.included } : d)),
      };
    case "remove":
      return { ...state, drafts: state.drafts.filter((d) => d.key !== action.key) };
    case "add":
      return {
        ...state,
        drafts: [
          ...state.drafts,
          {
            key: nextKey(),
            included: true,
            title: "",
            description: "",
            priority: "medium",
            due_date: null,
            due_phrase: null,
            source_quote: null,
          },
        ],
      };
    case "dismissWarnings":
      return { ...state, warnings: [] };
    case "clear":
      return initialDraftState;
  }
}

/** Per-draft validation errors for included drafts, keyed by draft key. */
export function validateDrafts(drafts: DraftTask[]): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const d of drafts) {
    if (!d.included) continue;
    const title = d.title.trim();
    if (!title) errors[d.key] = "Add a title or exclude this task.";
    else if (title.length > LIMITS.titleMax) errors[d.key] = `Keep the title under ${LIMITS.titleMax} characters.`;
    else if (d.description.trim().length > LIMITS.descriptionMax)
      errors[d.key] = `Keep the description under ${LIMITS.descriptionMax} characters.`;
  }
  return errors;
}

/** The included drafts, normalised for saving. */
export function draftsToSave(drafts: DraftTask[]) {
  return drafts
    .filter((d) => d.included)
    .map((d) => ({
      title: d.title.trim(),
      description: d.description.trim() || null,
      priority: d.priority,
      due_date: d.due_date,
    }));
}
