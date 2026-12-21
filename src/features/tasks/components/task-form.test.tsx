import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { EMPTY_TASK_FORM } from "../validation";
import { TaskForm } from "./task-form";

describe("TaskForm", () => {
  it("shows a validation error and does not submit when the title is empty", async () => {
    const onSubmit = jest.fn();
    await render(<TaskForm defaultValues={EMPTY_TASK_FORM} submitLabel="Create task" onSubmit={onSubmit} />);
    await fireEvent.press(screen.getByTestId("task-submit"));
    expect(await screen.findByText("Give the task a title.")).toBeOnTheScreen();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits trimmed, validated values including priority and date", async () => {
    const onSubmit = jest.fn();
    await render(<TaskForm defaultValues={EMPTY_TASK_FORM} submitLabel="Create task" onSubmit={onSubmit} />);
    await fireEvent.changeText(screen.getByTestId("task-title-input"), "  Call the dentist  ");
    await fireEvent.changeText(screen.getByTestId("task-description-input"), "Ask about Friday");
    await fireEvent.press(screen.getByTestId("task-priority-high"));
    await fireEvent.press(screen.getByTestId("task-due-today"));
    await fireEvent.press(screen.getByTestId("task-submit"));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const values = onSubmit.mock.calls[0][0];
    expect(values).toMatchObject({
      title: "Call the dentist",
      description: "Ask about Friday",
      priority: "high",
      status: "todo",
    });
    expect(values.due_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("in edit mode, shows status and disables saving until something changes", async () => {
    const onSubmit = jest.fn();
    await render(
      <TaskForm
        showStatus
        submitLabel="Save changes"
        defaultValues={{ title: "Existing", description: "", status: "todo", priority: "medium", due_date: null }}
        onSubmit={onSubmit}
      />,
    );
    expect(screen.getByTestId("task-status")).toBeOnTheScreen();
    expect(screen.getByTestId("task-submit")).toBeDisabled();
    await fireEvent.press(screen.getByTestId("task-status-done"));
    expect(screen.getByTestId("task-submit")).toBeEnabled();
  });
});
