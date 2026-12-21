/**
 * Security tests for public.tasks: RLS isolation between users, anonymous
 * access, and column-level privileges.
 */
import type { PGlite } from "@electric-sql/pglite";
import { asAnon, asUser, commitAsUser, createTestDb, createUser } from "./harness";

let db: PGlite;
let alice: string;
let bob: string;
let aliceTaskId: string;

beforeAll(async () => {
  db = await createTestDb();
  alice = await createUser(db, "alice@example.com");
  bob = await createUser(db, "bob@example.com");
  aliceTaskId = await commitAsUser(db, alice, async (tx) => {
    const { rows } = await tx.query<{ id: string }>(
      "insert into public.tasks (title, priority) values ('Alice private task', 'high') returning id",
    );
    return rows[0].id;
  });
}, 30_000);

afterAll(async () => {
  await db?.close();
});

describe("RLS: users only ever see and change their own tasks", () => {
  it("lets the owner read their task", async () => {
    const rows = await asUser(db, alice, async (tx) => (await tx.query("select id from public.tasks")).rows);
    expect(rows).toEqual([{ id: aliceTaskId }]);
  });

  it("hides other users' tasks from select", async () => {
    const rows = await asUser(db, bob, async (tx) => (await tx.query("select * from public.tasks")).rows);
    expect(rows).toEqual([]);
  });

  it("silently matches zero rows when updating another user's task", async () => {
    const affected = await asUser(
      db,
      bob,
      async (tx) =>
        (await tx.query("update public.tasks set title = 'pwned' where id = $1 returning id", [aliceTaskId])).rows,
    );
    expect(affected).toEqual([]);
  });

  it("silently matches zero rows when deleting another user's task", async () => {
    const affected = await asUser(
      db,
      bob,
      async (tx) => (await tx.query("delete from public.tasks where id = $1 returning id", [aliceTaskId])).rows,
    );
    expect(affected).toEqual([]);
    const { rows } = await db.query("select title from public.tasks where id = $1", [aliceTaskId]);
    expect(rows).toEqual([{ title: "Alice private task" }]);
  });

  it("refuses to create a task on behalf of another user", async () => {
    await expect(
      asUser(db, bob, (tx) => tx.query("insert into public.tasks (title, user_id) values ('spoof', $1)", [alice])),
    ).rejects.toThrow(/permission denied/);
  });

  it("stamps new tasks with the caller's id automatically", async () => {
    const owner = await asUser(
      db,
      bob,
      async (tx) =>
        (await tx.query<{ user_id: string }>("insert into public.tasks (title) values ('Mine') returning user_id"))
          .rows[0].user_id,
    );
    expect(owner).toBe(bob);
  });
});

describe("anon role has no access at all", () => {
  it.each([
    ["select", "select * from public.tasks"],
    ["insert", "insert into public.tasks (title) values ('x')"],
    ["update", "update public.tasks set title = 'x'"],
    ["delete", "delete from public.tasks"],
    ["read audit log", "select * from public.ai_extractions"],
    ["call start_ai_extraction", "select public.start_ai_extraction(10)"],
    [
      "call finish_ai_extraction",
      "select public.finish_ai_extraction('00000000-0000-0000-0000-000000000000'::uuid, true)",
    ],
  ])("denies %s", async (_label, sql) => {
    await expect(asAnon(db, (tx) => tx.query(sql))).rejects.toThrow(/permission denied/);
  });
});

describe("column-level privileges protect server-managed columns", () => {
  it.each([
    ["user_id", `user_id = '${"00000000-0000-0000-0000-000000000000"}'`],
    ["completed_at", "completed_at = now()"],
    ["created_at", "created_at = now() - interval '1 year'"],
    ["updated_at", "updated_at = now()"],
    ["source", "source = 'ai'"],
    ["extraction_id", "extraction_id = null"],
  ])("blocks updating %s", async (_label, assignment) => {
    await expect(
      asUser(db, alice, (tx) => tx.query(`update public.tasks set ${assignment} where id = $1`, [aliceTaskId])),
    ).rejects.toThrow(/permission denied/);
  });

  it.each(["completed_at", "created_at", "updated_at", "id"])("blocks setting %s on insert", async (column) => {
    const value = column === "id" ? "gen_random_uuid()" : "now()";
    await expect(
      asUser(db, alice, (tx) => tx.query(`insert into public.tasks (title, ${column}) values ('x', ${value})`)),
    ).rejects.toThrow(/permission denied/);
  });

  it("allows updating the user-editable columns", async () => {
    const row = await asUser(
      db,
      alice,
      async (tx) =>
        (
          await tx.query<{ title: string; status: string; priority: string; due_date: string }>(
            `update public.tasks
              set title = 'Edited', description = 'More detail', status = 'in_progress',
                  priority = 'low', due_date = '2027-01-15'
            where id = $1
        returning title, status, priority, due_date::text`,
            [aliceTaskId],
          )
        ).rows[0],
    );
    expect(row).toEqual({ title: "Edited", status: "in_progress", priority: "low", due_date: "2027-01-15" });
  });
});
