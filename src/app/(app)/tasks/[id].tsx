import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, Text, View, Platform } from "react-native";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { ErrorView, LoadingView, MessageView } from "@/components/ui/state-views";
import { ScreenScrollView } from "@/components/ui/screen-scroll-view";
import { TaskForm } from "@/features/tasks/components/task-form";
import { useDeleteTask, useTask, useUpdateTask } from "@/features/tasks/hooks";
import { toTaskInput } from "@/features/tasks/validation";
import { AppError, errorMessage } from "@/lib/errors";
import { formatShortDate, todayIso, toIsoDate } from "@/features/tasks/dates";
import { useTheme } from "@/theme/use-theme";

export default function EditTaskScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, spacing, typography } = useTheme();
  const taskQuery = useTask(id);
  const updateTask = useUpdateTask();
  const deleteTask = useDeleteTask();
  const [error, setError] = useState<string | null>(null);

  if (taskQuery.isPending) return <LoadingView />;
  if (taskQuery.isError) {
    if (taskQuery.error instanceof AppError && taskQuery.error.code === "NOT_FOUND") {
      return (
        <MessageView
          icon="search-outline"
          title="Task not found"
          message="It may have been deleted."
          action={{ label: "Back to tasks", onPress: () => router.back() }}
        />
      );
    }
    return <ErrorView message={errorMessage(taskQuery.error)} onRetry={() => taskQuery.refetch()} />;
  }

  const task = taskQuery.data;

  const confirmDelete = () => {
    const doDelete = () => {
      deleteTask.mutate(task.id, { onError: (e) => Alert.alert("Couldn't delete the task", errorMessage(e)) });
      router.back();
    };
    if (Platform.OS === "web") return doDelete();
    Alert.alert("Delete this task?", `"${task.title}" will be permanently deleted.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: doDelete },
    ]);
  };

  return (
    <ScreenScrollView>
      {error ? <Banner tone="error">{error}</Banner> : null}
      <TaskForm
        key={task.id}
        showStatus
        submitLabel="Save changes"
        defaultValues={{
          title: task.title,
          description: task.description ?? "",
          status: task.status,
          priority: task.priority,
          due_date: task.due_date,
        }}
        onSubmit={async (values) => {
          setError(null);
          try {
            await updateTask.mutateAsync({ id: task.id, patch: toTaskInput(values) });
            router.back();
          } catch (e) {
            setError(errorMessage(e));
          }
        }}
      />
      <View style={{ gap: spacing.sm }}>
        <Button
          testID="task-delete"
          label="Delete task"
          icon="trash-outline"
          variant="danger"
          onPress={confirmDelete}
          fullWidth
        />
        <Text style={[typography.small, { color: colors.textSubtle, textAlign: "center" }]}>
          {task.source === "ai" ? "Created with AI · " : ""}Created{" "}
          {formatShortDate(toIsoDate(new Date(task.created_at)), todayIso())}
          {task.completed_at
            ? ` · Completed ${formatShortDate(toIsoDate(new Date(task.completed_at)), todayIso())}`
            : ""}
        </Text>
      </View>
    </ScreenScrollView>
  );
}
