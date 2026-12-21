/**
 * React Query hooks for tasks.
 *
 * Mutations that the user expects to feel instant (toggle, edit, delete)
 * are optimistic: the cache updates immediately, rolls back if the server
 * rejects the change, and refetches afterwards to reconcile with the
 * server's truth (e.g. trigger-set completed_at).
 *
 * Overlapping mutations (a double-tapped checkbox, toggling two tasks quickly)
 * share a mutation key. A mutation only writes its server row, rolls back or
 * refetches when it is the last one in flight; otherwise a stale response could
 * overwrite a newer optimistic state and make the UI flicker.
 */
import { type QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createTask, deleteTask, getTask, listTasks, updateTask } from "./api";
import type { Task, TaskInput, TaskPatch } from "./types";

export const taskKeys = {
  all: ["tasks"] as const,
  list: () => [...taskKeys.all, "list"] as const,
  detail: (id: string) => [...taskKeys.all, "detail", id] as const,
};

export const TASK_MUTATION_KEY = [...taskKeys.all, "mutation"] as const;

/** True when this is the only task mutation still running. */
const isLastMutation = (queryClient: QueryClient) => queryClient.isMutating({ mutationKey: TASK_MUTATION_KEY }) === 1;

export function useTasks() {
  return useQuery({ queryKey: taskKeys.list(), queryFn: listTasks });
}

export function useTask(id: string) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: taskKeys.detail(id),
    queryFn: () => getTask(id),
    // Open instantly from the list cache; refresh in the background.
    initialData: () => queryClient.getQueryData<Task[]>(taskKeys.list())?.find((t) => t.id === id),
    initialDataUpdatedAt: () => queryClient.getQueryState(taskKeys.list())?.dataUpdatedAt,
  });
}

/** Applies a patch the way the server would, for optimistic display. */
export function applyPatch(task: Task, patch: TaskPatch, now: Date = new Date()): Task {
  const next: Task = { ...task, ...patch, updated_at: now.toISOString() };
  if (patch.status !== undefined) {
    if (patch.status === "done") next.completed_at = task.status === "done" ? task.completed_at : now.toISOString();
    else next.completed_at = null;
  }
  return next;
}

type Snapshot = { list?: Task[]; detail?: Task };

async function snapshot(queryClient: QueryClient, id: string): Promise<Snapshot> {
  await queryClient.cancelQueries({ queryKey: taskKeys.all });
  return {
    list: queryClient.getQueryData<Task[]>(taskKeys.list()),
    detail: queryClient.getQueryData<Task>(taskKeys.detail(id)),
  };
}

function restore(queryClient: QueryClient, id: string, snap: Snapshot | undefined) {
  if (!snap) return;
  queryClient.setQueryData(taskKeys.list(), snap.list);
  if (snap.detail) queryClient.setQueryData(taskKeys.detail(id), snap.detail);
}

export function useCreateTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: TaskInput) => createTask(input),
    onSuccess: (task) => {
      queryClient.setQueryData<Task[]>(taskKeys.list(), (old) => [task, ...(old ?? [])]);
      queryClient.setQueryData(taskKeys.detail(task.id), task);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: taskKeys.list() }),
  });
}

export function useUpdateTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: TASK_MUTATION_KEY,
    mutationFn: ({ id, patch }: { id: string; patch: TaskPatch }) => updateTask(id, patch),
    onMutate: async ({ id, patch }) => {
      const snap = await snapshot(queryClient, id);
      queryClient.setQueryData<Task[]>(taskKeys.list(), (old) =>
        old?.map((t) => (t.id === id ? applyPatch(t, patch) : t)),
      );
      queryClient.setQueryData<Task>(taskKeys.detail(id), (old) => (old ? applyPatch(old, patch) : old));
      return snap;
    },
    onError: (_error, { id }, snap) => {
      if (isLastMutation(queryClient)) restore(queryClient, id, snap);
    },
    onSuccess: (task) => {
      if (!isLastMutation(queryClient)) return;
      queryClient.setQueryData<Task[]>(taskKeys.list(), (old) => old?.map((t) => (t.id === task.id ? task : t)));
      queryClient.setQueryData(taskKeys.detail(task.id), task);
    },
    onSettled: () => {
      if (isLastMutation(queryClient)) return queryClient.invalidateQueries({ queryKey: taskKeys.list() });
    },
  });
}

export function useDeleteTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: TASK_MUTATION_KEY,
    mutationFn: (id: string) => deleteTask(id),
    onMutate: async (id) => {
      const snap = await snapshot(queryClient, id);
      queryClient.setQueryData<Task[]>(taskKeys.list(), (old) => old?.filter((t) => t.id !== id));
      return snap;
    },
    onError: (_error, id, snap) => {
      if (isLastMutation(queryClient)) restore(queryClient, id, snap);
    },
    onSuccess: (_data, id) => queryClient.removeQueries({ queryKey: taskKeys.detail(id) }),
    onSettled: () => {
      if (isLastMutation(queryClient)) return queryClient.invalidateQueries({ queryKey: taskKeys.list() });
    },
  });
}
