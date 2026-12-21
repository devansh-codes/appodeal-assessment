import type { ExtractTasksResponse } from "@contract";
import { draftReducer, draftsToSave, initialDraftState, validateDrafts } from "./drafts";

const response: ExtractTasksResponse = {
  extraction_id: "0a6b9a8e-36f6-4a5d-8a7d-5d2f6a1d9c00",
  reference_date: "2026-12-16",
  warnings: ['Merged a duplicate of "Fix bug".'],
  tasks: [
    {
      title: "Review marketing report",
      description: null,
      priority: "medium",
      due_date: "2026-12-17",
      due_phrase: "Tomorrow",
      source_quote: "review the marketing report",
    },
    {
      title: "Fix authentication bug",
      description: "Highest priority",
      priority: "high",
      due_date: "2026-12-18",
      due_phrase: "by Friday",
      source_quote: "fix the authentication bug by Friday",
    },
  ],
};

const loaded = () => draftReducer(initialDraftState, { type: "load", response });

describe("draftReducer", () => {
  it("loads a response into included, editable drafts with unique keys", () => {
    const state = loaded();
    expect(state.extractionId).toBe(response.extraction_id);
    expect(state.warnings).toEqual(response.warnings);
    expect(state.drafts).toHaveLength(2);
    expect(state.drafts.every((d) => d.included)).toBe(true);
    expect(new Set(state.drafts.map((d) => d.key)).size).toBe(2);
    expect(state.drafts[0].description).toBe("");
  });

  it("updates a single draft", () => {
    const state = loaded();
    const key = state.drafts[1].key;
    const next = draftReducer(state, { type: "update", key, patch: { title: "Fix login bug", priority: "low" } });
    expect(next.drafts[1]).toMatchObject({ title: "Fix login bug", priority: "low" });
    expect(next.drafts[0]).toBe(state.drafts[0]);
  });

  it("drops the source phrase when the user changes the date", () => {
    const state = loaded();
    const key = state.drafts[0].key;
    const next = draftReducer(state, { type: "update", key, patch: { due_date: "2026-12-24" } });
    expect(next.drafts[0].due_phrase).toBeNull();
  });

  it("toggles, removes and adds drafts", () => {
    let state = loaded();
    state = draftReducer(state, { type: "toggle", key: state.drafts[0].key });
    expect(state.drafts[0].included).toBe(false);
    state = draftReducer(state, { type: "remove", key: state.drafts[1].key });
    expect(state.drafts).toHaveLength(1);
    state = draftReducer(state, { type: "add" });
    expect(state.drafts[1]).toMatchObject({ title: "", included: true, priority: "medium" });
  });

  it("dismisses warnings and clears everything", () => {
    expect(draftReducer(loaded(), { type: "dismissWarnings" }).warnings).toEqual([]);
    expect(draftReducer(loaded(), { type: "clear" })).toEqual(initialDraftState);
  });
});

describe("validateDrafts", () => {
  it("flags included drafts with a blank or overlong title", () => {
    let state = draftReducer(loaded(), { type: "add" });
    const blankKey = state.drafts[2].key;
    state = draftReducer(state, { type: "update", key: state.drafts[0].key, patch: { title: "x".repeat(201) } });
    const errors = validateDrafts(state.drafts);
    expect(Object.keys(errors).sort()).toEqual([blankKey, state.drafts[0].key].sort());
  });

  it("ignores excluded drafts", () => {
    let state = draftReducer(loaded(), { type: "add" });
    state = draftReducer(state, { type: "toggle", key: state.drafts[2].key });
    expect(validateDrafts(state.drafts)).toEqual({});
  });
});

describe("draftsToSave", () => {
  it("returns only included drafts, trimmed, with null for an empty description", () => {
    let state = loaded();
    state = draftReducer(state, { type: "update", key: state.drafts[0].key, patch: { title: "  Review report  " } });
    state = draftReducer(state, { type: "toggle", key: state.drafts[1].key });
    expect(draftsToSave(state.drafts)).toEqual([
      { title: "Review report", description: null, priority: "medium", due_date: "2026-12-17" },
    ]);
  });
});
