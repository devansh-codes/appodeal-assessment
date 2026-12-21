import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";
import { draftReducer, initialDraftState } from "@/features/extraction/drafts";
import { createTasksFromExtraction } from "@/features/tasks/api";
import { AppError } from "@/lib/errors";
import { renderWithProviders } from "@/test/render";
import ReviewScreen from "../(app)/review";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/features/tasks/api", () => ({ createTasksFromExtraction: jest.fn() }));
jest.mock("expo-router", () => ({ router: { push: jest.fn(), replace: jest.fn(), dismissTo: jest.fn() } }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const mockSave = createTasksFromExtraction as jest.MockedFunction<typeof createTasksFromExtraction>;
const EXTRACTION_ID = "0a6b9a8e-36f6-4a5d-8a7d-5d2f6a1d9c00";

const drafts = draftReducer(initialDraftState, {
  type: "load",
  response: {
    extraction_id: EXTRACTION_ID,
    reference_date: "2026-12-16",
    warnings: ['Merged a duplicate of "Fix authentication bug".'],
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
        title: "Schedule meeting with Peter",
        description: null,
        priority: "medium",
        due_date: null,
        due_phrase: null,
        source_quote: "schedule a meeting with Peter",
      },
      {
        title: "Fix authentication bug",
        description: null,
        priority: "high",
        due_date: "2026-12-18",
        due_phrase: "by Friday",
        source_quote: "fix the authentication bug by Friday",
      },
    ],
  },
});

beforeEach(() => jest.clearAllMocks());

describe("ReviewScreen", () => {
  it("shows every suggestion with its warnings and source", async () => {
    await renderWithProviders(<ReviewScreen />, { drafts });
    expect(screen.getByText(/AI found 3 tasks/)).toBeOnTheScreen();
    expect(screen.getByTestId("review-warnings")).toBeOnTheScreen();
    expect(screen.getByTestId("draft-2-title").props.value).toBe("Fix authentication bug");
    expect(screen.getByText(/From “by Friday” → Fri, Dec 18/)).toBeOnTheScreen();
    expect(screen.getByText("Save 3 tasks")).toBeOnTheScreen();
  });

  it("saves only included, edited drafts in one call and returns to the list", async () => {
    mockSave.mockResolvedValue([{} as never, {} as never]);
    await renderWithProviders(<ReviewScreen />, { drafts });

    await fireEvent.changeText(screen.getByTestId("draft-0-title"), "Review Q4 marketing report");
    await fireEvent.press(screen.getByTestId("draft-1-include")); // exclude the meeting
    expect(screen.getByText("Save 2 tasks")).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId("save-drafts"));

    await waitFor(() => expect(mockSave).toHaveBeenCalledTimes(1));
    expect(mockSave).toHaveBeenCalledWith(EXTRACTION_ID, [
      { title: "Review Q4 marketing report", description: null, priority: "medium", due_date: "2026-12-17" },
      { title: "Fix authentication bug", description: null, priority: "high", due_date: "2026-12-18" },
    ]);
    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith({ pathname: "/", params: { added: "2" } }));
  });

  it("blocks saving while an included draft has no title", async () => {
    await renderWithProviders(<ReviewScreen />, { drafts });
    await fireEvent.changeText(screen.getByTestId("draft-0-title"), "   ");
    await fireEvent.press(screen.getByTestId("save-drafts"));
    expect(await screen.findByText("Add a title or exclude this task.")).toBeOnTheScreen();
    expect(mockSave).not.toHaveBeenCalled();
  });

  it("keeps the drafts and shows an error if saving fails", async () => {
    mockSave.mockRejectedValue(new AppError("NETWORK", "You appear to be offline."));
    await renderWithProviders(<ReviewScreen />, { drafts });
    await fireEvent.press(screen.getByTestId("save-drafts"));
    expect(await screen.findByText("You appear to be offline.")).toBeOnTheScreen();
    expect(screen.getByTestId("draft-0-title")).toBeOnTheScreen();
    expect(router.dismissTo).not.toHaveBeenCalled();
  });

  it("disables saving when everything is excluded", async () => {
    await renderWithProviders(<ReviewScreen />, { drafts });
    for (const i of [0, 1, 2]) await fireEvent.press(screen.getByTestId(`draft-${i}-include`));
    expect(screen.getByTestId("save-drafts")).toBeDisabled();
    expect(screen.getByText("Select tasks to save")).toBeOnTheScreen();
  });

  it("supports removing and adding drafts", async () => {
    await renderWithProviders(<ReviewScreen />, { drafts });
    await fireEvent.press(screen.getByTestId("draft-1-remove"));
    expect(screen.getByText("Save 2 tasks")).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId("add-draft"));
    expect(screen.getByText("Save 3 tasks")).toBeOnTheScreen();
  });

  it("redirects home when there is nothing to review", async () => {
    await renderWithProviders(<ReviewScreen />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/"));
  });
});
