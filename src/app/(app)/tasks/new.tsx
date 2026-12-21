import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { Banner } from "@/components/ui/banner";
import { ScreenScrollView } from "@/components/ui/screen-scroll-view";
import { TaskForm } from "@/features/tasks/components/task-form";
import { useCreateTask } from "@/features/tasks/hooks";
import { EMPTY_TASK_FORM, toTaskInput } from "@/features/tasks/validation";
import { errorMessage } from "@/lib/errors";

export default function NewTaskScreen() {
  const createTask = useCreateTask();
  const [error, setError] = useState<string | null>(null);

  return (
    <ScreenScrollView>
      {error ? <Banner tone="error">{error}</Banner> : null}
      <View>
        <TaskForm
          defaultValues={EMPTY_TASK_FORM}
          submitLabel="Create task"
          onSubmit={async (values) => {
            setError(null);
            try {
              await createTask.mutateAsync(toTaskInput(values));
              router.back();
            } catch (e) {
              setError(errorMessage(e));
            }
          }}
        />
      </View>
    </ScreenScrollView>
  );
}
