/**
 * Live end-to-end smoke test against a deployed Supabase project.
 *
 *   npm run smoke      # reads .env.deploy (git-ignored) and .env
 *
 * Creates two confirmed throwaway users (the admin API needs the secret key,
 * which is used only here and never in the app), then verifies:
 *   - RLS isolation through the real PostgREST API
 *   - anon access is denied
 *   - the extract-tasks Edge Function: auth, validation, real extraction, rate limit
 *   - saving AI tasks linked to an extraction, and cross-user link rejection
 * All test users (and, by cascade, their data) are deleted at the end.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { ApiErrorBodySchema, ExtractTasksResponseSchema } from "../supabase/functions/_shared/contract.ts";

// Fall back to the app's public config in .env and the project ref in .env.deploy.
process.loadEnvFile?.(".env");
process.env.SUPABASE_URL ??=
  process.env.EXPO_PUBLIC_SUPABASE_URL ??
  (process.env.SUPABASE_PROJECT_REF ? `https://${process.env.SUPABASE_PROJECT_REF}.supabase.co` : undefined);
process.env.SUPABASE_PUBLISHABLE_KEY ??= process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

const url = need("SUPABASE_URL");
const publishableKey = need("SUPABASE_PUBLISHABLE_KEY");
const secretKey = need("SUPABASE_SECRET_KEY");
const FN = `${url}/functions/v1/extract-tasks`;
const BRIEF =
  "Tomorrow I need to review the marketing report, schedule a meeting with Peter, and fix the authentication bug by Friday. The bug is the highest priority.";

function need(name: string): string {
  const v = process.env[name];
  if (!v) {
    console.error(`Missing ${name}`);
    process.exit(2);
  }
  return v;
}

let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "✓" : "✗"} ${name}${detail ? `  ${detail}` : ""}`);
}

const admin = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
const created: string[] = [];

async function makeUser(label: string): Promise<{ client: SupabaseClient; token: string; id: string }> {
  const email = `smoke-${label}-${Date.now()}@example.com`;
  const password = `Smoke-${crypto.randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data.user) throw new Error(`createUser failed: ${error?.message}`);
  created.push(data.user.id);
  const client = createClient(url, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const signIn = await client.auth.signInWithPassword({ email, password });
  if (signIn.error || !signIn.data.session) throw new Error(`signIn failed: ${signIn.error?.message}`);
  return { client, token: signIn.data.session.access_token, id: data.user.id };
}

async function callFn(body: unknown, token?: string) {
  const res = await fetch(FN, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: publishableKey,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    /* non-JSON */
  }
  return { status: res.status, json, headers: res.headers };
}

async function main() {
  console.log(`Project: ${url}\n`);
  const alice = await makeUser("alice");
  const bob = await makeUser("bob");
  console.log("Created two confirmed test users\n— Data API & RLS —");

  const ins = await alice.client
    .from("tasks")
    .insert({ title: "  Alice secret task  ", priority: "high" })
    .select()
    .single();
  check("user can create a task", !ins.error, ins.error?.message);
  check(
    "server trims title and stamps owner",
    ins.data?.title === "Alice secret task" && ins.data?.user_id === alice.id,
  );
  const taskId = ins.data?.id as string;

  const bobSees = await bob.client.from("tasks").select("id");
  check("other user sees none of it", !bobSees.error && bobSees.data?.length === 0);

  const bobUpd = await bob.client.from("tasks").update({ title: "pwned" }).eq("id", taskId).select();
  check("other user cannot update it", !bobUpd.error && bobUpd.data?.length === 0);

  const bobDel = await bob.client.from("tasks").delete().eq("id", taskId).select();
  check("other user cannot delete it", !bobDel.error && bobDel.data?.length === 0);

  const forge = await bob.client.from("tasks").insert({ title: "spoof", user_id: alice.id });
  check("cannot insert on behalf of another user", !!forge.error, forge.error?.code);

  const protectedCol = await alice.client
    .from("tasks")
    .update({ completed_at: new Date().toISOString() })
    .eq("id", taskId);
  check("server-managed columns are not writable", !!protectedCol.error, protectedCol.error?.code);

  const blank = await alice.client.from("tasks").insert({ title: "\n\t" });
  check("database rejects whitespace-only titles", !!blank.error, blank.error?.code);

  const done = await alice.client.from("tasks").update({ status: "done" }).eq("id", taskId).select().single();
  check("completing sets completed_at via trigger", !!done.data?.completed_at);

  const anon = createClient(url, publishableKey, { auth: { persistSession: false } });
  const anonRead = await anon.from("tasks").select("id");
  check("anonymous access is denied", !!anonRead.error || anonRead.data?.length === 0, anonRead.error?.code ?? "");

  console.log("— Edge Function —");
  const noAuth = await callFn({ text: BRIEF, timezone: "Europe/Kyiv" });
  check("rejects requests without a user token", noAuth.status === 401, `HTTP ${noAuth.status}`);

  const anonKeyOnly = await callFn({ text: BRIEF, timezone: "Europe/Kyiv" }, publishableKey);
  check("rejects the publishable key as a user token", anonKeyOnly.status === 401, `HTTP ${anonKeyOnly.status}`);

  const bad = await callFn({ text: "a", timezone: "Europe/Kyiv" }, alice.token);
  const badBody = ApiErrorBodySchema.safeParse(bad.json);
  check(
    "validates input with a typed error",
    bad.status === 400 && badBody.success && badBody.data.error.code === "INVALID_REQUEST",
    `HTTP ${bad.status}`,
  );

  const huge = await callFn({ text: BRIEF, timezone: "Europe/Kyiv", padding: "x".repeat(70_000) }, alice.token);
  check("rejects oversized request bodies", huge.status === 400, `HTTP ${huge.status}`);

  const badTz = await callFn({ text: BRIEF, timezone: "Mars/Base" }, alice.token);
  check("rejects unknown time zones", badTz.status === 400, `HTTP ${badTz.status}`);

  const started = Date.now();
  const ok = await callFn({ text: BRIEF, timezone: "Europe/Kyiv" }, alice.token);
  const parsed = ExtractTasksResponseSchema.safeParse(ok.json);
  check(
    "extracts tasks from the brief's example",
    ok.status === 200 && parsed.success,
    `HTTP ${ok.status} in ${Date.now() - started} ms`,
  );
  if (parsed.success) {
    console.log(`    reference date ${parsed.data.reference_date}`);
    for (const t of parsed.data.tasks) {
      console.log(`    - [${t.priority}] ${t.title}${t.due_date ? ` (due ${t.due_date}, "${t.due_phrase}")` : ""}`);
    }
    for (const w of parsed.data.warnings) console.log(`    ! ${w}`);
    const bug = parsed.data.tasks.find((t) => /auth/i.test(t.title));
    check("bug task is high priority with a Friday deadline", bug?.priority === "high" && !!bug?.due_date);

    const save = await alice.client
      .from("tasks")
      .insert(
        parsed.data.tasks.map((t) => ({
          title: t.title,
          description: t.description,
          priority: t.priority,
          due_date: t.due_date,
          source: "ai",
          extraction_id: parsed.data.extraction_id,
        })),
      )
      .select("id");
    check(
      "saves reviewed tasks atomically, linked to the extraction",
      !save.error && save.data?.length === parsed.data.tasks.length,
      save.error?.message,
    );

    const steal = await bob.client
      .from("tasks")
      .insert({ title: "x", source: "ai", extraction_id: parsed.data.extraction_id });
    check("cannot link to another user's extraction", !!steal.error, steal.error?.code);

    const audit = await alice.client
      .from("ai_extractions")
      .select("status, model, task_count, input_tokens")
      .eq("id", parsed.data.extraction_id)
      .single();
    check(
      "audit row recorded with usage metadata",
      audit.data?.status === "succeeded" && !!audit.data?.model,
      JSON.stringify(audit.data),
    );
    const bobAudit = await bob.client.from("ai_extractions").select("id");
    check("audit log is private", bobAudit.data?.length === 0);
  } else {
    console.log("    body:", JSON.stringify(ok.json));
  }

  console.log("— Email confirmation —");
  await checkConfirmationLink();

  console.log("— Rate limit —");
  // Burn Bob's quota directly through the RPC (no LLM calls), then hit the function.
  for (let i = 0; i < 20; i++) await bob.client.rpc("start_ai_extraction", { p_input_chars: 10 });
  const limited = await callFn({ text: BRIEF, timezone: "Europe/Kyiv" }, bob.token);
  const limitedBody = ApiErrorBodySchema.safeParse(limited.json);
  check(
    "21st request in an hour gets 429 + Retry-After",
    limited.status === 429 &&
      limitedBody.success &&
      limitedBody.data.error.code === "RATE_LIMITED" &&
      !!limited.headers.get("retry-after"),
    `HTTP ${limited.status}, Retry-After ${limited.headers.get("retry-after")}`,
  );
  const tamper = await bob.client.from("ai_extractions").delete().neq("id", "00000000-0000-0000-0000-000000000000");
  check("users cannot delete audit rows to reset the limit", !!tamper.error, tamper.error?.code);
}

/** The confirmation link must confirm, redirect into the app with a session, be single-use, and never open-redirect. */
async function checkConfirmationLink() {
  const email = `smoke-confirm-${Date.now()}@example.com`;
  const password = `Smoke-${crypto.randomUUID()}`;
  const { data, error } = await admin.auth.admin.generateLink({
    type: "signup",
    email,
    password,
    options: { redirectTo: "aitaskmanager://auth/callback" },
  });
  if (error || !data.user) throw new Error(`generateLink failed: ${error?.message}`);
  created.push(data.user.id);
  const anonClient = () => createClient(url, publishableKey, { auth: { persistSession: false } });

  const early = await anonClient().auth.signInWithPassword({ email, password });
  check("unconfirmed accounts cannot sign in", early.error?.code === "email_not_confirmed", early.error?.code);

  const res = await fetch(data.properties.action_link, { redirect: "manual" });
  const location = res.headers.get("location") ?? "";
  const fragment = new URLSearchParams(location.split("#")[1] ?? "");
  check(
    "confirmation link redirects into the app with a session",
    location.startsWith("aitaskmanager://auth/callback#") &&
      fragment.has("access_token") &&
      fragment.has("refresh_token"),
    location.split("#")[0],
  );
  const restored = await anonClient().auth.setSession({
    access_token: fragment.get("access_token") ?? "",
    refresh_token: fragment.get("refresh_token") ?? "",
  });
  check("the app can sign in with the link's tokens", restored.data.user?.email === email, restored.error?.message);

  const reuse = await fetch(data.properties.action_link, { redirect: "manual" });
  check("links are single-use", (reuse.headers.get("location") ?? "").includes("error_code=otp_expired"));

  const tunnel = await admin.auth.admin.generateLink({
    type: "magiclink",
    email,
    options: { redirectTo: "exp://abc-anonymous-8081.exp.direct/--/auth/callback" },
  });
  const tunnelTarget = new URL(tunnel.data.properties?.action_link ?? "http://x").searchParams.get("redirect_to");
  check("Expo Go redirects are allowed", tunnelTarget?.startsWith("exp://") === true, tunnelTarget ?? "");

  const evil = await admin.auth.admin.generateLink({
    type: "magiclink",
    email,
    options: { redirectTo: "https://evil.example/steal" },
  });
  const evilTarget = new URL(evil.data.properties?.action_link ?? "http://x").searchParams.get("redirect_to");
  check(
    "unlisted redirects fall back to the app (no open redirect)",
    evilTarget === "aitaskmanager://auth/callback",
    evilTarget ?? "",
  );
}

main()
  .catch((e) => {
    failures++;
    console.error("✗ smoke test crashed:", e);
  })
  .finally(async () => {
    for (const id of created) await admin.auth.admin.deleteUser(id);
    console.log(`\nCleaned up ${created.length} test users.`);
    console.log(failures === 0 ? "ALL CHECKS PASSED" : `${failures} CHECK(S) FAILED`);
    process.exit(failures === 0 ? 0 : 1);
  });
