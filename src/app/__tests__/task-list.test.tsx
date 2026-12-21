import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { useLocalSearchParams } from "expo-router";
import { listTasks, updateTask } from "@/features/tasks/api";
import { addDaysIso, todayIso } from "@/features/tasks/dates";
import { makeTask } from "@/test/factories";
import { renderWithProviders } from "@/test/render";
import TaskListScreen from "../(app)/index";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/features/auth/auth-provider", () => ({
  useAuth: () => ({ session: { user: { email: "dev@example.com" } }, signOut: jest.fn() }),
}));
jest.mock("@/features/tasks/api", () => ({ listTasks: jest.fn(), updateTask: jest.fn(), getTask: jest.fn() }));
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), setParams: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  Stack: { Screen: () => null },
}));

const mockList = listTasks as jest.Mock;
const mockUpdate = updateTask as jest.Mock;
const today = todayIso();

beforeEach(() => {
  jest.clearAllMocks();
  (useLocalSearchParams as jest.Mock).mockReturnValue({});
});

describe("TaskListScreen", () => {
  it("summarises the day and groups tasks into sections", async () => {
    mockList.mockResolvedValue([
      makeTask({ title: "Overdue invoice", due_date: addDaysIso(today, -2), priority: "high" }),
      makeTask({ title: "Fix the bug", due_date: today }),
      makeTask({ title: "Someday", due_date: null }),
      makeTask({ title: "Already done", status: "done", completed_at: "2026-12-01T00:00:00Z" }),
    ]);
    await renderWithProviders(<TaskListScreen />);

    expect(await screen.findByText("1 due today · 1 overdue")).toBeOnTheScreen();
    expect(screen.getByText("Active 3")).toBeOnTheScreen();
    expect(screen.getByText("Done 1")).toBeOnTheScreen();
    expect(screen.getByText("OVERDUE · 1")).toBeOnTheScreen();
    expect(screen.getByText("TODAY · 1")).toBeOnTheScreen();
    expect(screen.queryByText("Already done")).toBeNull(); // completed tasks live under "Done"
  });

  it("offers Undo after completing a task, restoring its previous status", async () => {
    const task = makeTask({ title: "Ship it", status: "in_progress" });
    mockList.mockResolvedValue([task]);
    mockUpdate.mockImplementation(async (id: string, patch: object) => ({ ...task, ...patch }));
    await renderWithProviders(<TaskListScreen />);

    await fireEvent.press(await screen.findByTestId(`task-toggle-${task.id}`));
    expect(await screen.findByText("Completed “Ship it”")).toBeOnTheScreen();
    expect(mockUpdate).toHaveBeenCalledWith(task.id, { status: "done" });

    await fireEvent.press(screen.getByTestId("undo-toast-action"));
    await waitFor(() => expect(mockUpdate).toHaveBeenLastCalledWith(task.id, { status: "in_progress" }));
    expect(screen.queryByTestId("undo-toast")).toBeNull();
  });

  it("confirms tasks added by AI", async () => {
    (useLocalSearchParams as jest.Mock).mockReturnValue({ added: "3" });
    mockList.mockResolvedValue([makeTask()]);
    await renderWithProviders(<TaskListScreen />);
    expect(await screen.findByText("3 tasks added.")).toBeOnTheScreen();
  });

  it("guides a brand-new user", async () => {
    mockList.mockResolvedValue([]);
    await renderWithProviders(<TaskListScreen />);
    expect(await screen.findByText("No tasks yet")).toBeOnTheScreen();
    expect(screen.getByText("Let’s get your first task in.")).toBeOnTheScreen();
  });

  it("shows a retryable error when tasks can't load", async () => {
    mockList.mockRejectedValue(new Error("Network request failed"));
    await renderWithProviders(<TaskListScreen />);
    expect(await screen.findByText(/connection|network|offline/i)).toBeOnTheScreen();
  });
});
