import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createTasksFromExtraction, type DraftToSave } from "@/features/tasks/api";
import { taskKeys } from "@/features/tasks/hooks";
import type { Task } from "@/features/tasks/types";
import { requestExtraction } from "./api";

export function useExtractTasks() {
  return useMutation({
    mutationFn: ({ text, signal }: { text: string; signal?: AbortSignal }) => requestExtraction(text, { signal }),
  });
}

export function useSaveDrafts() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ extractionId, drafts }: { extractionId: string; drafts: DraftToSave[] }) =>
      createTasksFromExtraction(extractionId, drafts),
    onSuccess: (tasks) => {
      queryClient.setQueryData<Task[]>(taskKeys.list(), (old) => [...tasks, ...(old ?? [])]);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: taskKeys.list() }),
  });
}
