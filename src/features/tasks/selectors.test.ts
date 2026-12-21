import { makeTask } from "@/test/factories";
import { compareOpenTasks, countTasks, groupTasks, sectionKeyFor } from "./selectors";

const TODAY = "2026-12-16";

describe("sectionKeyFor", () => {
  it.each([
    [{ status: "done" as const, due_date: "2026-12-01" }, "completed"],
    [{ due_date: null }, "someday"],
    [{ due_date: "2026-12-15" }, "overdue"],
    [{ due_date: TODAY }, "today"],
    [{ due_date: "2026-12-17" }, "upcoming"],
  ])("classifies %o as %s", (overrides, key) => {
    expect(sectionKeyFor(makeTask(overrides), TODAY)).toBe(key);
  });
});

describe("compareOpenTasks", () => {
  it("orders by deadline, undated last, then priority, then newest", () => {
    const tasks = [
      makeTask({ title: "undated-high", priority: "high" }),
      makeTask({ title: "later", due_date: "2026-12-20" }),
      makeTask({ title: "soon-low", due_date: "2026-12-17", priority: "low" }),
      makeTask({ title: "soon-high", due_date: "2026-12-17", priority: "high" }),
    ];
    expect([...tasks].sort(compareOpenTasks).map((t) => t.title)).toEqual([
      "soon-high",
      "soon-low",
      "later",
      "undated-high",
    ]);
  });
});

describe("groupTasks", () => {
  const tasks = [
    makeTask({ title: "overdue", due_date: "2026-12-10" }),
    makeTask({ title: "today", due_date: TODAY }),
    makeTask({ title: "upcoming", due_date: "2026-12-30" }),
    makeTask({ title: "someday" }),
    makeTask({ title: "done-old", status: "done", completed_at: "2026-12-01T10:00:00Z" }),
    makeTask({ title: "done-new", status: "done", completed_at: "2026-12-15T10:00:00Z" }),
  ];

  it("shows only open tasks in sections for the active filter", () => {
    const sections = groupTasks(tasks, "active", TODAY);
    expect(sections.map((s) => s.key)).toEqual(["overdue", "today", "upcoming", "someday"]);
    expect(sections.flatMap((s) => s.data).some((t) => t.status === "done")).toBe(false);
  });

  it("shows completed tasks newest first for the completed filter", () => {
    const sections = groupTasks(tasks, "completed", TODAY);
    expect(sections).toHaveLength(1);
    expect(sections[0].data.map((t) => t.title)).toEqual(["done-new", "done-old"]);
  });

  it("includes everything, with completed last, for the all filter", () => {
    const keys = groupTasks(tasks, "all", TODAY).map((s) => s.key);
    expect(keys).toEqual(["overdue", "today", "upcoming", "someday", "completed"]);
  });

  it("omits empty sections and returns [] for no tasks", () => {
    expect(groupTasks([], "active", TODAY)).toEqual([]);
    expect(groupTasks([makeTask({ due_date: TODAY })], "active", TODAY).map((s) => s.key)).toEqual(["today"]);
  });

  it("does not mutate the input array", () => {
    const copy = [...tasks];
    groupTasks(tasks, "all", TODAY);
    expect(tasks).toEqual(copy);
  });
});

describe("countTasks", () => {
  it("counts active, completed, overdue and total", () => {
    const counts = countTasks(
      [
        makeTask({ due_date: "2026-12-01" }),
        makeTask({ due_date: "2026-12-01", status: "done", completed_at: "2026-12-02T00:00:00Z" }),
        makeTask(),
        makeTask({ due_date: TODAY }),
        makeTask({ due_date: TODAY, status: "done", completed_at: "2026-12-16T09:00:00Z" }),
      ],
      TODAY,
    );
    expect(counts).toEqual({ active: 3, completed: 2, overdue: 1, dueToday: 1, all: 5 });
  });
});
