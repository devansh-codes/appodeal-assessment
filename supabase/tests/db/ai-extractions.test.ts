/**
 * Tests for the AI extraction audit log, its rate limit and the link from
 * tasks to extractions.
 */
import type { PGlite } from "@electric-sql/pglite";
import { asUser, commitAsUser, createTestDb, createUser } from "./harness";

let db: PGlite;
let alice: string;
let bob: string;
let aliceExtraction: string;

beforeAll(async () => {
  db = await createTestDb();
  alice = await createUser(db, "alice@example.com");
  bob = await createUser(db, "bob@example.com");
  aliceExtraction = await commitAsUser(db, alice, async (tx) => {
    const { rows } = await tx.query<{ id: string }>("select public.start_ai_extraction(120) as id");
    return rows[0].id;
  });
}, 30_000);

afterAll(async () => {
  await db?.close();
});

describe("start_ai_extraction", () => {
  it("records a pending extraction owned by the caller (metadata only)", async () => {
    const { rows } = await db.query(
      "select user_id, status, input_chars, completed_at from public.ai_extractions where id = $1",
      [aliceExtraction],
    );
    expect(rows).toEqual([{ user_id: alice, status: "pending", input_chars: 120, completed_at: null }]);
  });

  it.each([0, -5, 20001])("rejects input_chars = %i", async (n) => {
    await expect(asUser(db, alice, (tx) => tx.query("select public.start_ai_extraction($1)", [n]))).rejects.toThrow(
      /out of range/,
    );
  });

  it("enforces 20 extractions per rolling hour, then raises PT429 with a retry hint", async () => {
    const result = await asUser(db, bob, async (tx) => {
      for (let i = 0; i < 20; i++) await tx.query("select public.start_ai_extraction(10)");
      try {
        await tx.query("select public.start_ai_extraction(10)");
        return null;
      } catch (error) {
        return error as { code?: string; hint?: string; message: string };
      }
    });
    expect(result).not.toBeNull();
    expect(result?.code).toBe("PT429");
    const retryAfter = Number(result?.hint);
    expect(retryAfter).toBeGreaterThanOrEqual(1);
    expect(retryAfter).toBeLessThanOrEqual(3600);
  });

  it("counts extractions older than an hour out of the window", async () => {
    const carol = await createUser(db, "carol@example.com");
    // Seed 20 old extractions directly as superuser.
    await db.query(
      `insert into public.ai_extractions (user_id, input_chars, created_at)
       select $1, 10, now() - interval '61 minutes' from generate_series(1, 20)`,
      [carol],
    );
    const id = await asUser(
      db,
      carol,
      async (tx) => (await tx.query<{ id: string }>("select public.start_ai_extraction(10) as id")).rows[0].id,
    );
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("closes extractions abandoned for over 5 minutes as failed, leaving recent ones pending", async () => {
    const dave = await createUser(db, "dave@example.com");
    const { rows } = await db.query<{ id: string; age: string }>(
      `insert into public.ai_extractions (user_id, input_chars, created_at)
       values ($1, 10, now() - interval '10 minutes'), ($1, 10, now() - interval '1 minute')
       returning id, case when created_at < now() - interval '5 minutes' then 'old' else 'new' end as age`,
      [dave],
    );
    await commitAsUser(db, dave, (tx) => tx.query("select public.start_ai_extraction(10)"));
    const after = await db.query<{ id: string; status: string; error_code: string | null; done: boolean }>(
      "select id, status, error_code, completed_at is not null as done from public.ai_extractions where user_id = $1",
      [dave],
    );
    const byId = Object.fromEntries(after.rows.map((r) => [r.id, r]));
    const old = rows.find((r) => r.age === "old")!;
    const recent = rows.find((r) => r.age === "new")!;
    expect(byId[old.id]).toMatchObject({ status: "failed", error_code: "ABANDONED", done: true });
    expect(byId[recent.id]).toMatchObject({ status: "pending", done: false });
  });

  it("only lets an extraction be finished once", async () => {
    const erin = await createUser(db, "erin@example.com");
    const id = await commitAsUser(
      db,
      erin,
      async (tx) => (await tx.query<{ id: string }>("select public.start_ai_extraction(10) as id")).rows[0].id,
    );
    const finish = (tx: Parameters<Parameters<typeof asUser>[2]>[0]) =>
      tx.query("select public.finish_ai_extraction($1, true, 'm', 1, 10, 1, 1, null)", [id]);
    await commitAsUser(db, erin, finish);
    await asUser(db, erin, finish).catch(() => undefined);
    const { rows } = await db.query<{ status: string; task_count: number }>(
      "select status, task_count from public.ai_extractions where id = $1",
      [id],
    );
    expect(rows[0]).toEqual({ status: "succeeded", task_count: 1 });
    await expect(
      asUser(db, erin, (tx) => tx.query("select public.finish_ai_extraction($1, false, 'x', 99, 1, 1, 1, 'E')", [id])),
    ).resolves.toBeDefined();
    const again = await db.query<{ task_count: number }>("select task_count from public.ai_extractions where id = $1", [
      id,
    ]);
    expect(again.rows[0].task_count).toBe(1);
  });

  it("rate limits are per user", async () => {
    // Bob was rate limited above (rolled back), but Alice is unaffected regardless.
    const id = await asUser(
      db,
      alice,
      async (tx) => (await tx.query<{ id: string }>("select public.start_ai_extraction(10) as id")).rows[0].id,
    );
    expect(id).toBeTruthy();
  });
});

describe("finish_ai_extraction", () => {
  it("completes the caller's pending extraction exactly once", async () => {
    const rows = await asUser(db, alice, async (tx) => {
      await tx.query("select public.finish_ai_extraction($1, true, 'claude-test', 3, 1234, 900, 120, null)", [
        aliceExtraction,
      ]);
      // A second call must not overwrite the first outcome.
      await tx.query("select public.finish_ai_extraction($1, false, 'other', 0, 1, 1, 1, 'AI_TIMEOUT')", [
        aliceExtraction,
      ]);
      return (
        await tx.query(
          "select status, model, task_count, latency_ms, error_code from public.ai_extractions where id = $1",
          [aliceExtraction],
        )
      ).rows;
    });
    expect(rows).toEqual([
      { status: "succeeded", model: "claude-test", task_count: 3, latency_ms: 1234, error_code: null },
    ]);
  });

  it("cannot complete someone else's extraction", async () => {
    await asUser(db, bob, (tx) =>
      tx.query("select public.finish_ai_extraction($1, false, 'x', 0, 1, 1, 1, 'HACKED')", [aliceExtraction]),
    );
    const { rows } = await db.query("select status from public.ai_extractions where id = $1", [aliceExtraction]);
    expect(rows).toEqual([{ status: "pending" }]);
  });
});

describe("ai_extractions table access", () => {
  it("lets users read only their own audit rows", async () => {
    const aliceRows = await asUser(
      db,
      alice,
      async (tx) => (await tx.query("select id from public.ai_extractions")).rows,
    );
    const bobRows = await asUser(db, bob, async (tx) => (await tx.query("select id from public.ai_extractions")).rows);
    expect(aliceRows).toEqual([{ id: aliceExtraction }]);
    expect(bobRows).toEqual([]);
  });

  it.each([
    ["insert", "insert into public.ai_extractions (input_chars) values (1)"],
    ["update", "update public.ai_extractions set status = 'succeeded'"],
    ["delete (which would reset the rate limit)", "delete from public.ai_extractions"],
  ])("forbids direct %s", async (_label, sql) => {
    await expect(asUser(db, alice, (tx) => tx.query(sql))).rejects.toThrow(/permission denied/);
  });
});

describe("tasks.extraction_id", () => {
  it("lets a user link AI tasks to their own extraction", async () => {
    const row = await asUser(
      db,
      alice,
      async (tx) =>
        (
          await tx.query(
            "insert into public.tasks (title, source, extraction_id) values ('AI task', 'ai', $1) returning source, extraction_id",
            [aliceExtraction],
          )
        ).rows[0],
    );
    expect(row).toEqual({ source: "ai", extraction_id: aliceExtraction });
  });

  it("refuses links to another user's extraction (RLS with check)", async () => {
    await expect(
      asUser(db, bob, (tx) =>
        tx.query("insert into public.tasks (title, source, extraction_id) values ('Sneaky', 'ai', $1)", [
          aliceExtraction,
        ]),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("requires source = 'ai' when an extraction is linked", async () => {
    await expect(
      asUser(db, alice, (tx) =>
        tx.query("insert into public.tasks (title, source, extraction_id) values ('Mismatch', 'manual', $1)", [
          aliceExtraction,
        ]),
      ),
    ).rejects.toThrow(/tasks_extraction_requires_ai_source/);
  });

  it("keeps tasks when their extraction record is deleted (ON DELETE SET NULL)", async () => {
    const remaining = await db.transaction(async (tx) => {
      const { rows } = await tx.query<{ id: string }>(
        "insert into public.ai_extractions (user_id, input_chars) values ($1, 5) returning id",
        [alice],
      );
      const task = await tx.query<{ id: string }>(
        "insert into public.tasks (user_id, title, source, extraction_id) values ($1, 'Orphan-to-be', 'ai', $2) returning id",
        [alice, rows[0].id],
      );
      await tx.query("delete from public.ai_extractions where id = $1", [rows[0].id]);
      const after = await tx.query("select extraction_id from public.tasks where id = $1", [task.rows[0].id]);
      await tx.rollback();
      return after.rows;
    });
    expect(remaining).toEqual([{ extraction_id: null }]);
  });
});
