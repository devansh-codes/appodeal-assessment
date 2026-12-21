import { fireEvent, render, screen } from "@testing-library/react-native";
import { makeTask } from "@/test/factories";
import { TaskRow } from "./task-row";

const TODAY = "2026-12-16";

describe("TaskRow", () => {
  it("shows the title, priority and a human due date", async () => {
    const task = makeTask({ title: "Fix auth bug", priority: "high", due_date: "2026-12-17" });
    await render(<TaskRow task={task} today={TODAY} onToggle={jest.fn()} onPress={jest.fn()} />);
    expect(screen.getByText("Fix auth bug")).toBeOnTheScreen();
    expect(screen.getByText("High")).toBeOnTheScreen();
    expect(screen.getByText("Tomorrow")).toBeOnTheScreen();
  });

  it("flags overdue tasks", async () => {
    const task = makeTask({ due_date: "2026-12-01" });
    await render(<TaskRow task={task} today={TODAY} onToggle={jest.fn()} onPress={jest.fn()} />);
    expect(screen.getByText("Overdue · Dec 1")).toBeOnTheScreen();
  });

  it("calls onToggle from the checkbox and onPress from the row", async () => {
    const task = makeTask({ title: "Toggle me" });
    const onToggle = jest.fn();
    const onPress = jest.fn();
    await render(<TaskRow task={task} today={TODAY} onToggle={onToggle} onPress={onPress} />);

    await fireEvent.press(screen.getByRole("checkbox", { name: 'Mark "Toggle me" as done' }));
    expect(onToggle).toHaveBeenCalledWith(task);

    await fireEvent.press(screen.getByTestId(`task-row-${task.id}`));
    expect(onPress).toHaveBeenCalledWith(task);
  });

  it("renders completed tasks as checked with an accessible label", async () => {
    const task = makeTask({ title: "Done thing", status: "done", completed_at: "2026-12-15T00:00:00Z" });
    await render(<TaskRow task={task} today={TODAY} onToggle={jest.fn()} onPress={jest.fn()} />);
    expect(screen.getByRole("checkbox", { name: 'Mark "Done thing" as not done' })).toBeChecked();
    expect(screen.getByLabelText(/Done thing, completed/)).toBeOnTheScreen();
  });

  it("marks AI-created tasks", async () => {
    await render(<TaskRow task={makeTask({ source: "ai" })} today={TODAY} onToggle={jest.fn()} onPress={jest.fn()} />);
    expect(screen.getByLabelText("Created with AI")).toBeOnTheScreen();
  });
});
