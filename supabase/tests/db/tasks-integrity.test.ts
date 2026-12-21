/**
 * Data-integrity tests for public.tasks: defaults, constraints and the
 * normalisation / completed_at trigger.
 */
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { asUser, createTestDb, createUser } from "./harness";

let db: PGlite;
let user: string;

beforeAll(async () => {
  db = await createTestDb();
  user = await createUser(db, "user@example.com");
}, 30_000);

afterAll(async () => {
  await db?.close();
});

type TaskRow = {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  source: string;
  due_date: string | null;
  completed_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

const insert = async (tx: Transaction, columns: Record<string, unknown>) => {
  const keys = Object.keys(columns);
  const { rows } = await tx.query<TaskRow>(
    `insert into public.tasks (${keys.join(", ")}) values (${keys.map((_, i) => `$${i + 1}`).join(", ")}) returning *`,
    Object.values(columns),
  );
  return rows[0];
};

describe("defaults", () => {
  it("applies sensible defaults", async () => {
    const row = await asUser(db, user, (tx) => insert(tx, { title: "Defaults" }));
    expect(row).toMatchObject({
      status: "todo",
      priority: "medium",
      source: "manual",
      description: null,
      due_date: null,
      completed_at: null,
    });
    expect(row.created_at).toBeInstanceOf(Date);
  });
});

describe("constraints", () => {
  it.each([
    ["an empty title", { title: "" }, /tasks_title_check|check constraint/],
    ["a whitespace-only title", { title: "    " }, /check constraint/],
    ["a title of only newlines and tabs", { title: "\n\t\n" }, /check constraint/],
    ["a null title", { title: null }, /null value/],
    ["a 201-character title", { title: "x".repeat(201) }, /check constraint/],
    ["a 2001-character description", { title: "ok", description: "x".repeat(2001) }, /check constraint/],
    ["an unknown status", { title: "ok", status: "archived" }, /invalid input value for enum/],
    ["an unknown priority", { title: "ok", priority: "critical" }, /invalid input value for enum/],
    ["an invalid date", { title: "ok", due_date: "2026-02-30" }, /date/],
    [
      "a link to a non-existent extraction",
      { title: "ok", source: "ai", extraction_id: "00000000-0000-0000-0000-000000000000" },
      /row-level security/,
    ],
  ])("rejects %s", async (_label, columns, pattern) => {
    await expect(asUser(db, user, (tx) => insert(tx, columns))).rejects.toThrow(pattern);
  });

  it("accepts a 200-character title and a 2000-character description", async () => {
    const row = await asUser(db, user, (tx) => insert(tx, { title: "x".repeat(200), description: "y".repeat(2000) }));
    expect(row.title).toHaveLength(200);
  });
});

describe("normalisation trigger", () => {
  it("trims the title and turns a blank description into null", async () => {
    const row = await asUser(db, user, (tx) => insert(tx, { title: "  Padded  ", description: "   " }));
    expect(row.title).toBe("Padded");
    expect(row.description).toBeNull();
  });

  it("bumps updated_at on update but never created_at", async () => {
    const [before, after] = await asUser(db, user, async (tx) => {
      const created = await insert(tx, { title: "Timestamps" });
      const { rows } = await tx.query<TaskRow>(
        "update public.tasks set title = 'Timestamps 2' where id = $1 returning *",
        [created.id],
      );
      return [created, rows[0]];
    });
    expect(after.created_at.getTime()).toBe(before.created_at.getTime());
    // Inside one transaction now() is constant, so equal is acceptable; it must never go backwards.
    expect(after.updated_at.getTime()).toBeGreaterThanOrEqual(before.updated_at.getTime());
  });
});

describe("completed_at follows status", () => {
  it("is set when a task is created as done", async () => {
    const row = await asUser(db, user, (tx) => insert(tx, { title: "Already done", status: "done" }));
    expect(row.completed_at).toBeInstanceOf(Date);
  });

  it("is set on completion, preserved while done, and cleared on reopen", async () => {
    const states = await asUser(db, user, async (tx) => {
      const task = await insert(tx, { title: "Lifecycle" });
      const set = async (sql: string) =>
        (await tx.query<TaskRow>(`update public.tasks set ${sql} where id = $1 returning *`, [task.id])).rows[0];
      const done = await set("status = 'done'");
      const edited = await set("title = 'Lifecycle (edited)'");
      const reopened = await set("status = 'todo'");
      return { task, done, edited, reopened };
    });
    expect(states.task.completed_at).toBeNull();
    expect(states.done.completed_at).toBeInstanceOf(Date);
    expect(states.edited.completed_at?.getTime()).toBe(states.done.completed_at?.getTime());
    expect(states.reopened.completed_at).toBeNull();
  });
});

describe("account deletion", () => {
  it("cascades to the user's tasks and extractions without FK errors", async () => {
    const doomed = await createUser(db, "doomed@example.com");
    await db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: doomed })]);
      await tx.exec("set local role authenticated");
      const { rows } = await tx.query<{ id: string }>("select public.start_ai_extraction(50) as id");
      await tx.query("insert into public.tasks (title, source, extraction_id) values ('From AI', 'ai', $1)", [
        rows[0].id,
      ]);
    });

    await db.query("delete from auth.users where id = $1", [doomed]);

    const tasks = await db.query("select 1 from public.tasks where user_id = $1", [doomed]);
    const extractions = await db.query("select 1 from public.ai_extractions where user_id = $1", [doomed]);
    expect(tasks.rows).toHaveLength(0);
    expect(extractions.rows).toHaveLength(0);
  });
});
