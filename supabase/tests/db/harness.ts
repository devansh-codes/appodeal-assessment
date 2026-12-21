/**
 * Test harness: applies the real migrations to an in-process Postgres
 * (PGlite) on top of a minimal Supabase stub, and lets tests run SQL as a
 * specific user, as `anon`, or as the superuser.
 */
import { PGlite, type Transaction } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "../..");
const STUB = fs.readFileSync(path.join(__dirname, "supabase-stub.sql"), "utf8");
const MIGRATIONS = fs
  .readdirSync(path.join(ROOT, "migrations"))
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => fs.readFileSync(path.join(ROOT, "migrations", f), "utf8"));

export async function createTestDb(): Promise<PGlite> {
  const db = await PGlite.create();
  await db.exec(STUB);
  for (const sql of MIGRATIONS) await db.exec(sql);
  return db;
}

export async function createUser(db: PGlite, email: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>("insert into auth.users (email) values ($1) returning id", [email]);
  return rows[0].id;
}

type Role = { kind: "user"; id: string } | { kind: "anon" };

/**
 * Runs `fn` inside a transaction impersonating a PostgREST request: the role is
 * switched and the JWT claims are set, exactly as Supabase does per request.
 * The transaction always rolls back, so each call starts from the same
 * committed state.
 */
async function runAs<T>(db: PGlite, role: Role, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  let result: T | undefined;
  let failure: unknown;
  const rollback = new Error("__rollback__");
  try {
    await db.transaction(async (tx) => {
      const claims = role.kind === "user" ? { sub: role.id, role: "authenticated" } : { role: "anon" };
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
      await tx.exec(`set local role ${role.kind === "user" ? "authenticated" : "anon"}`);
      try {
        result = await fn(tx);
      } catch (error) {
        failure = error;
      }
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
  if (failure) throw failure;
  return result as T;
}

export const asUser = <T>(db: PGlite, id: string, fn: (tx: Transaction) => Promise<T>) =>
  runAs(db, { kind: "user", id }, fn);

export const asAnon = <T>(db: PGlite, fn: (tx: Transaction) => Promise<T>) => runAs(db, { kind: "anon" }, fn);

/**
 * Like asUser but commits, for building up state shared between steps.
 */
export async function commitAsUser<T>(db: PGlite, id: string, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: id, role: "authenticated" }),
    ]);
    await tx.exec("set local role authenticated");
    return fn(tx);
  });
}
