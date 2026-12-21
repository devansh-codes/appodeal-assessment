import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { PropsWithChildren } from "react";
import { makeTask } from "@/test/factories";
import { deleteTask, listTasks, updateTask } from "./api";
import { taskKeys, useDeleteTask, useTasks, useUpdateTask } from "./hooks";
import type { Task } from "./types";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("./api", () => ({
  listTasks: jest.fn(),
  getTask: jest.fn(),
  createTask: jest.fn(),
  updateTask: jest.fn(),
  deleteTask: jest.fn(),
}));

const mockUpdate = updateTask as jest.Mock;
const mockDelete = deleteTask as jest.Mock;
const mockList = listTasks as jest.Mock;

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function setup(tasks: Task[]) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity }, mutations: { retry: false } },
  });
  client.setQueryData(taskKeys.list(), tasks);
  const wrapper = ({ children }: PropsWithChildren) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const list = () => client.getQueryData<Task[]>(taskKeys.list())!;
  return { client, wrapper, list };
}

beforeEach(() => jest.clearAllMocks());

describe("useUpdateTask", () => {
  it("updates the list instantly, then keeps the server's row", async () => {
    const task = makeTask();
    const { wrapper, list } = setup([task]);
    const server = { ...task, status: "done" as const, completed_at: "2026-12-16T09:00:00.000Z" };
    const pending = deferred<Task>();
    mockUpdate.mockReturnValue(pending.promise);
    mockList.mockResolvedValue([server]);
    const { result } = await renderHook(() => useUpdateTask(), { wrapper });

    await act(async () => {
      result.current.mutate({ id: task.id, patch: { status: "done" } });
    });
    await waitFor(() => expect(list()[0].status).toBe("done"));
    expect(list()[0].completed_at).not.toBeNull(); // optimistic, mirrors the trigger

    await act(async () => pending.resolve(server));
    await waitFor(() => expect(list()[0].completed_at).toBe(server.completed_at));
  });

  it("rolls back when the server rejects the change", async () => {
    const task = makeTask({ title: "Original" });
    const { wrapper, list } = setup([task]);
    mockUpdate.mockRejectedValue(new Error("nope"));
    mockList.mockResolvedValue([task]);
    const { result } = await renderHook(() => useUpdateTask(), { wrapper });

    await act(async () => {
      result.current.mutate({ id: task.id, patch: { title: "Changed" } });
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(list()[0].title).toBe("Original");
  });

  it("does not let an earlier response overwrite a newer optimistic state (double tap)", async () => {
    const task = makeTask();
    const { wrapper, list } = setup([task]);
    const first = deferred<Task>();
    const second = deferred<Task>();
    mockUpdate.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    mockList.mockResolvedValue([task]);
    // Render the list query too, as the screen does: invalidation only refetches observed queries.
    const { result } = await renderHook(
      () => {
        useTasks();
        return useUpdateTask();
      },
      { wrapper },
    );

    await act(async () => {
      result.current.mutate({ id: task.id, patch: { status: "done" } });
    });
    await act(async () => {
      result.current.mutate({ id: task.id, patch: { status: "todo" } });
    });
    await waitFor(() => expect(list()[0].status).toBe("todo"));

    // The first (now stale) response arrives while the second is still in flight.
    await act(async () => first.resolve({ ...task, status: "done", completed_at: "2026-12-16T09:00:00.000Z" }));
    expect(list()[0].status).toBe("todo");
    expect(mockList).not.toHaveBeenCalled(); // no mid-flight refetch either

    await act(async () => second.resolve({ ...task, status: "todo" }));
    await waitFor(() => expect(mockList).toHaveBeenCalledTimes(1)); // reconciles once, at the end
    expect(list()[0].status).toBe("todo");
  });
});

describe("useDeleteTask", () => {
  it("removes the task instantly and restores it if the delete fails", async () => {
    const keep = makeTask({ title: "Keep" });
    const doomed = makeTask({ title: "Delete me" });
    const { wrapper, list } = setup([keep, doomed]);
    const pending = deferred<void>();
    mockDelete.mockReturnValue(pending.promise);
    mockList.mockResolvedValue([keep, doomed]);
    const { result } = await renderHook(() => useDeleteTask(), { wrapper });

    await act(async () => {
      result.current.mutate(doomed.id);
    });
    await waitFor(() => expect(list().map((t) => t.title)).toEqual(["Keep"]));

    await act(async () => pending.reject(new Error("offline")));
    await waitFor(() => expect(list().map((t) => t.title)).toEqual(["Keep", "Delete me"]));
  });
});
