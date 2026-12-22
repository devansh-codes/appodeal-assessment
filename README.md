# AI Task Manager

A mobile task manager that turns messy notes into structured tasks with an LLM. Paste a brain dump, review what the AI found, edit anything, and save.

Built with **Expo (React Native) + TypeScript**, **Supabase** (Auth, Postgres, RLS, Edge Functions) and **Claude** (Anthropic), called only from the server.

> 🎥 **Demo video:** [watch the 3-minute demo](docs/demo/ai-task-manager-demo.mp4) (1080p, no audio; captions on screen)

```
"Tomorrow I need to review the marketing report, schedule a meeting with Peter,
 and fix the authentication bug by Friday. The bug is the highest priority."

            ▼  extract-tasks Edge Function  ▼

  ☐ Review the marketing report     Medium   Tomorrow   ("Tomorrow")
  ☐ Schedule a meeting with Peter  Medium   Tomorrow   ("Tomorrow")
  ☐ Fix the authentication bug     High     Friday     ("by Friday")
```

---

## Screenshots

**Sign-up and sign-in**

<table>
  <tr>
    <td width="33%" valign="top"><img src="docs/screenshots/01-confirmed.png" alt="Email confirmed" width="100%"><br><sub><b>Email confirmed.</b> The link confirms the account on a hosted page, with no fragile deep link.</sub></td>
    <td width="33%" valign="top"><img src="docs/screenshots/02-sign-in.png" alt="Back to sign in" width="100%"><br><sub><b>Back to sign in.</b> Returning to the app lands here with the email pre-filled (blurred for privacy).</sub></td>
    <td width="33%" valign="top"><img src="docs/screenshots/03-empty.png" alt="First run" width="100%"><br><sub><b>First run.</b> The empty state points to adding a task by hand or with AI.</sub></td>
  </tr>
</table>

**Tasks**

<table>
  <tr>
    <td width="33%" valign="top"><img src="docs/screenshots/04-task-list.png" alt="Smart list" width="100%"><br><sub><b>Smart list.</b> Daily summary, Today and Upcoming sections, priority and deadline chips. The sparkle icon marks tasks created by AI.</sub></td>
    <td width="33%" valign="top"><img src="docs/screenshots/05-edit-task.png" alt="Edit" width="100%"><br><sub><b>Edit.</b> Title, description, priority, status and deadline, validated with the same rules as the database.</sub></td>
    <td width="33%" valign="top"><img src="docs/screenshots/06-complete-undo.png" alt="Complete and Undo" width="100%"><br><sub><b>Complete and Undo.</b> Instant (optimistic) update with an Undo toast; rolls back if the save fails.</sub></td>
  </tr>
</table>

**AI extraction**

<table>
  <tr>
    <td width="33%" valign="top"><img src="docs/screenshots/07-extracting.png" alt="Free text in" width="100%"><br><sub><b>Free text in.</b> The notes go to a Supabase Edge Function that calls Claude; the API key never reaches the phone.</sub></td>
    <td width="33%" valign="top"><img src="docs/screenshots/08-review.png" alt="Review before saving" width="100%"><br><sub><b>Review before saving.</b> Priorities and deadlines are inferred, and every date shows the phrase it came from.</sub></td>
    <td width="33%" valign="top"><img src="docs/screenshots/09-messy-notes.png" alt="Messy notes" width="100%"><br><sub><b>Messy notes.</b> Finished and cancelled items are skipped; “urgent” becomes High, “whenever” becomes Low with no date.</sub></td>
  </tr>
</table>

**Reliability**

<table>
  <tr>
    <td width="33%" valign="top"><img src="docs/screenshots/10-no-tasks.png" alt="Nothing actionable" width="100%"><br><sub><b>Nothing actionable.</b> A clear result instead of an invented task.</sub></td>
    <td width="33%" valign="top"><img src="docs/screenshots/11-offline.png" alt="Offline" width="100%"><br><sub><b>Offline.</b> A specific error with one-tap retry. Loading states, API errors and invalid AI responses are all handled.</sub></td>
    <td width="33%"></td>
  </tr>
</table>

---

## Contents

- [Screenshots](#screenshots)
- [Features](#features)
- [Architecture](#architecture)
- [Getting started](#getting-started)
- [Database design and security](#database-design-and-security)
- [AI integration](#ai-integration)
- [Reliability and error handling](#reliability-and-error-handling)
- [Testing](#testing)
- [Project structure](#project-structure)
- [Decisions and trade-offs](#decisions-and-trade-offs)
- [What I'd do next](#what-id-do-next)

---

## Features

**Requirements from the brief**

| Requirement                                      | Implementation                                                                                                                                                                                         |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Email sign-up / sign-in, persistent sessions     | Supabase Auth. The session is stored **encrypted** (AES-256 key in the iOS Keychain / Android Keystore) and survives restarts. Tokens refresh only while the app is in the foreground.                 |
| Create, edit, complete, delete tasks             | Title, description, status (`todo` / `in_progress` / `done`), priority (`low` / `medium` / `high`), optional deadline. Toggle, edit and delete are **optimistic**, with automatic rollback on failure. |
| AI extraction with review before saving          | Edge Function → Claude with **schema-constrained output** → server-side validation and normalisation → editable review screen → **one atomic insert**.                                                 |
| Supabase DB, RLS, server-side LLM                | RLS on every table, **column-level grants**, SECURITY DEFINER functions with a pinned `search_path`. The LLM key exists only in Edge Function secrets.                                                 |
| Loading states, API errors, invalid AI responses | A typed error contract shared by server and app. Invalid AI output gets a repair retry, item-level salvage and user-facing warnings.                                                                   |

**Beyond the brief**

- **Per-user AI rate limit** (20 per rolling hour), enforced atomically in Postgres. Returns `429` with `Retry-After`.
- **AI audit log** with model, latency, tokens and outcome per extraction. The submitted text is **never stored**.
- **Time-zone-correct deadlines:** "tomorrow" resolves in the user's time zone, from a precomputed calendar.
- **Traceability:** every AI task shows the phrase its deadline came from and a quote from your notes. Saved AI tasks link back to their extraction.
- **Prompt-injection hardening**, refusal handling and server-side fallback models.
- **Prompt eval suite** with 10 scenarios against the real model (`npm run eval:extraction`).
- **Complete auth flows:** email confirmation through a hosted "Email confirmed" page that returns you to a pre-filled sign-in screen, resend with cooldown, "already registered" detection, **forgot password** with an in-app "choose a new password" step, show/hide password.
- Smart list: a daily summary ("2 due today · 1 overdue"), Overdue / Today / Upcoming / No date sections, filters with counts, **Undo** after completing a task, pull to refresh.
- Light and dark mode, accessibility labels and roles throughout, haptics, a branded app icon and splash screen.
- **334 automated tests** plus a 30-check live smoke test against the deployed project, and CI on pushes and pull requests.

---

## Architecture

```mermaid
flowchart LR
  subgraph App["📱 Expo app"]
    UI["Screens (expo-router)"] --> RQ["React Query cache"]
    RQ --> Repo["Task repository"]
    UI --> Ext["Extraction client"]
  end

  subgraph Supabase
    Auth["Auth"]
    PG[("Postgres\nRLS + column grants")]
    subgraph Edge["Edge Function: extract-tasks"]
      H["Handler\nauth → validate → quota → extract"] --> N["Validate +\nnormalise"]
    end
  end

  LLM["Claude API\n(structured outputs)"]

  UI -- "sign in / up" --> Auth
  Repo -- "user JWT" --> PG
  Ext -- "user JWT" --> H
  H -- "RPC as the user\n(rate limit, audit)" --> PG
  H -- "server-side key" --> LLM
```

**Request flow for AI extraction**

1. The app sends `{ text, timezone }` with the user's JWT. The LLM key is never on the device.
2. The handler verifies the JWT and rejects the anon key. It then validates the body against the **shared Zod contract**.
3. `start_ai_extraction()` atomically checks the hourly quota and writes a pending audit row. It runs **as the user**, so the function never needs the service-role key.
4. Claude is called with a static system prompt, a dated calendar, and a JSON Schema for the output.
5. The output is parsed, validated, salvaged per item, deduplicated and re-checked against the contract. On structural failure it gets **one repair attempt**.
6. The outcome is recorded, and the app gets `{ extraction_id, tasks, warnings, reference_date }` or a typed error.
7. The user reviews and edits. The selected drafts are inserted in **one statement**, linked to the extraction.

The handler is written against web-standard `Request` / `Response` with injected dependencies. `index.ts` is the only Deno-specific file, so all the logic is unit-tested in Node.

---

## Getting started

### Prerequisites

- Node.js ≥ 22.13, plus [Expo Go](https://expo.dev/go) on your phone (or an iOS / Android simulator)
- A free [Supabase](https://supabase.com) project
- An [Anthropic API key](https://console.anthropic.com)

### 1. Install

```bash
git clone https://github.com/devansh-codes/appodeal-assessment.git
cd appodeal-assessment
npm install
```

### 2. Set up Supabase

```bash
cp .env.deploy.example .env.deploy                         # CLI token, project ref, DB password
cp supabase/functions/.env.example supabase/functions/.env  # ANTHROPIC_API_KEY
set -a; . ./.env.deploy; set +a

npx supabase link --project-ref $SUPABASE_PROJECT_REF
npx supabase db push --remote                              # applies supabase/migrations
npx supabase secrets set --env-file supabase/functions/.env # Anthropic key lives only on the server
npx supabase functions deploy extract-tasks
```

Then, in the Supabase dashboard under **Authentication**:

- **URL Configuration:** set the Site URL to `aitaskmanager://auth/callback` and add these Redirect URLs: `https://ai-task-manager.expo.app/auth/confirmed/**`, `aitaskmanager://**`, `exp://**` and `http://localhost:8081/**`.
- **Quickest way to try it:** under **Sign In / Providers → Email**, turn off **Confirm email**, so sign-up signs you straight in. Supabase's built-in email only delivers to members of the project's team (see the note below).

Optional: `npx supabase secrets set ANTHROPIC_MODEL=claude-sonnet-5-5` to switch models without a code change. The default is `claude-opus-5-5`.

### 3. Configure the app

```bash
cp .env.example .env
# EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY
# from Supabase → Project Settings → API. Both are public by design.
```

### Where secrets live

| File (all git-ignored, `chmod 600`) | Contents                                               | Who reads it                                                   |
| ----------------------------------- | ------------------------------------------------------ | -------------------------------------------------------------- |
| `.env`                              | Supabase URL and **publishable** key                   | The app bundle. Public by design; RLS is the security boundary |
| `supabase/functions/.env`           | `ANTHROPIC_API_KEY`                                    | Pushed to Supabase secrets. Never in the app or the repo       |
| `.env.deploy`                       | CLI access token, project ref, DB password, secret key | The Supabase CLI and `npm run smoke` only                      |

Each has a committed `*.example` template. The app never holds a privileged key: the Edge Function runs as the calling user, and the secret key is used only by the smoke test to create and delete throwaway accounts.

### 4. Run

```bash
npm start          # scan the QR code with Expo Go (phone and computer on the same Wi-Fi)
npm start -- --tunnel   # if they aren't on the same network
```

### 5. Run the tests

```bash
npm test           # all 338 tests; needs no keys or Supabase project (the database tests run real Postgres in-process)
npm run check      # lint, typecheck, then tests
```

If **Confirm email** is enabled in Supabase Auth (the default), sign-up shows a "check your email" screen. The confirmation link doesn't try to open the app: sign-up sends `emailRedirectTo` pointing at a small hosted page, [`web/auth/confirmed/`](web/auth/confirmed/index.html) (served from `https://ai-task-manager.expo.app/auth/confirmed/`, override with `EXPO_PUBLIC_EMAIL_CONFIRMED_URL`). Supabase confirms the account, then the page shows **Email confirmed** (or a clear "this link has expired" state). It also strips the one-time tokens from the address bar and revokes that browser session, so the browser isn't left signed in. When the user switches back to the app, the check-email screen notices the return to the foreground ([`use-return-to-app.ts`](src/features/auth/use-return-to-app.ts)) and moves to sign-in with the email pre-filled. This works the same in Expo Go, on any network, with no deep links involved.

Signing up with an email that already has an account goes to "You already have an account" and a pre-filled sign-in screen, rather than a "check your email" screen for an email that never comes. The check-email screen and an unconfirmed sign-in both offer **Resend confirmation email**, with a 60-second cooldown that matches Supabase's limit. With confirmation off, sign-up signs in immediately. The app handles both modes.

Password-reset links still open the app ([`auth-callback.ts`](src/features/auth/auth-callback.ts)) to show "choose a new password". Supabase's edge rejects redirect URLs whose host is a raw IP address, so the app omits those: that's fine in a simulator (`exp://localhost`) and in development or production builds (`aitaskmanager://`), but Expo Go on a **physical phone** needs `npx expo start --tunnel` for reset links.

> **Email delivery:** Supabase's built-in email sender is for development. It only delivers to members of the project's team and is limited to a few emails an hour. For anyone else to receive confirmation or reset emails, configure custom SMTP (Authentication → SMTP Settings), or turn off **Confirm email** for a demo.

The redirect URLs from step 2 make these links work; `supabase/config.jsonc` has the same values for local development. To change the hosted pages, edit `web/` and run `npm run web:deploy` (EAS Hosting).

### Useful scripts

| Script                    | What it does                                                                                                  |
| ------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `npm run check`           | Lint, then typecheck (app and backend), then all tests                                                        |
| `npm test`                | All 338 tests (app, Edge Function, database)                                                                  |
| `npm run web:deploy`      | Builds `web/` (the email-confirmed page) and deploys it to EAS Hosting                                        |
| `npm run test:db`         | Runs the real migrations in in-process Postgres and checks RLS, grants and constraints                        |
| `npm run typecheck:deno`  | Type-checks the Edge Function under Deno, the real runtime                                                    |
| `npm run eval:extraction` | Prompt eval against the live model (reads `supabase/functions/.env`; costs a few cents)                       |
| `npm run smoke`           | Live end-to-end checks against the deployed project (reads `.env.deploy`; creates and deletes two test users) |

---

## Database design and security

Schema: [`supabase/migrations/20261218120000_init_schema.sql`](supabase/migrations/20261218120000_init_schema.sql)

```
auth.users ─┬─< tasks                          ai_extractions >─┬─ auth.users
            │   id            uuid pk           id            uuid pk
            │   user_id       uuid → users      user_id       uuid → users
            │   title         text  (1..200)    status        pending|succeeded|failed
            │   description   text  (≤ 2000)    input_chars   int   (never the text itself)
            │   status        enum              model, task_count, latency_ms,
            │   priority      enum              input_tokens, output_tokens, error_code
            │   due_date      date              created_at, completed_at
            │   completed_at  timestamptz (trigger-managed)
            │   source        manual | ai
            │   extraction_id uuid → ai_extractions (on delete set null)
            │   created_at, updated_at
```

**Security layers, outermost first**

1. **No privileged keys on the device.** The app holds only the publishable key. The LLM key lives in Edge Function secrets, and the function calls Postgres with the user's JWT, never the service role.
2. **Explicit grants only.** `anon` gets nothing. `authenticated` gets `SELECT` and `DELETE`, plus `INSERT` / `UPDATE` **only on user-editable columns**. A client can't set `user_id`, `completed_at`, `created_at` or `source` on update.
3. **RLS on every table**, with `(select auth.uid())` evaluated once per statement (Supabase's recommended pattern). The insert policy also checks that a linked `extraction_id` belongs to the caller.
4. **Users can't tamper with the audit log in ways that matter.** There are no direct write grants: rows are only created and finished through two `SECURITY DEFINER` functions with `search_path = ''`. Users can't delete or backdate rows, so they can't reset their rate limit, and they can never touch another user's rows. (Because the function runs as the user, a user could call `finish_ai_extraction` on their own pending row with made-up usage numbers. That only falsifies their own cost metadata, an accepted trade-off for keeping the service role out of the request path.) Rows abandoned by a crashed request are closed as `failed` after 5 minutes.
5. **Race-free rate limiting.** A per-user advisory transaction lock serialises the quota check. It raises SQLSTATE `PT429` with the seconds to wait.
6. **Integrity in the database, not just the UI:** enums, length checks, `completed_at ⇔ status = 'done'` (CHECK plus trigger), `extraction_id ⇒ source = 'ai'`, trimmed titles, and cascades that are tested end to end.
7. **Indexes** match the access paths: `(user_id, status, due_date)` for the list, `(user_id, created_at desc)` for the quota window, and a partial index on the FK.

Every one of these is covered by tests in [`supabase/tests/db`](supabase/tests/db). The tests run the real migration against Postgres (PGlite), impersonating users and `anon` exactly the way PostgREST does.

---

## AI integration

Code: [`supabase/functions/_shared/extraction`](supabase/functions/_shared/extraction)

### Prompt design ([`prompt.ts`](supabase/functions/_shared/extraction/prompt.ts))

- **Static system prompt** with no dates or user data, so it's byte-identical on every request and can be cached. Per-request context goes in the user turn.
- **Explicit decision rules** for what counts as a task (split compound sentences, merge duplicates, skip completed or cancelled items, never invent), priority (relative cues like "highest priority" and "if there's time"), and deadlines (a date applies only to its own task unless stated for all).
- **Calendar lookup instead of date arithmetic.** The model gets today plus a 14-day table (`Fri 2026-12-18 (this Friday)`), which turns error-prone arithmetic into a lookup.
- **Traceability fields** (`due_phrase`, `source_quote`) make the model show its work, and the reviewer can check it.
- **Prompt-injection hardening.** User text sits inside `<user_text>` tags and is declared as data. Any attempt to close the tags from inside is escaped. The model has no tools, the output is schema-constrained, and a human reviews everything before it's saved.

### Defence in depth for model output

| Layer                                                                                    | Guards against                                                                                                                                                                                        |
| ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Structured outputs (`output_config.format` + JSON Schema)                                | Malformed JSON, missing fields, invalid enums                                                                                                                                                         |
| Loose parsing (fences, surrounding prose)                                                | Models or providers that ignore the schema                                                                                                                                                            |
| Per-item salvage in [`normalize.ts`](supabase/functions/_shared/extraction/normalize.ts) | Empty or overlong titles, impossible dates (`2026-02-30`), past or far-future deadlines, unknown priorities. One bad item doesn't discard the good ones; each problem becomes a user-visible warning. |
| Dedupe and cap (25)                                                                      | Repeated tasks, runaway output                                                                                                                                                                        |
| One repair attempt                                                                       | Structurally unusable output or `max_tokens` truncation. The retry includes the bad output and what was wrong with it.                                                                                |
| Contract check before responding                                                         | Anything that slipped through, so the app only ever receives contract-valid data                                                                                                                      |
| Client-side contract check                                                               | A misbehaving server                                                                                                                                                                                  |

### Error taxonomy (shared contract: [`contract.ts`](supabase/functions/_shared/contract.ts))

| Code                  | HTTP | Retryable | When                                                                                     |
| --------------------- | ---- | --------- | ---------------------------------------------------------------------------------------- |
| `INVALID_REQUEST`     | 400  | –         | Bad body, text out of range, unknown time zone (with field details)                      |
| `UNAUTHORIZED`        | 401  | –         | Missing or invalid JWT, or the anon key                                                  |
| `AI_REFUSED`          | 422  | –         | Model refused (after server-side fallback)                                               |
| `RATE_LIMITED`        | 429  | ✓         | Hourly quota reached (`Retry-After`)                                                     |
| `AI_INVALID_RESPONSE` | 502  | ✓         | Still unusable after the repair attempt                                                  |
| `AI_UNAVAILABLE`      | 503  | ✓         | Provider outage, overload or misconfiguration (details logged, never sent to the client) |
| `AI_TIMEOUT`          | 504  | ✓         | Over the 50 s budget (the request is aborted)                                            |

### Model choice

`claude-opus-5-5` at **low effort**: high accuracy on a well-specified task, with low latency. Server-side refusal fallbacks are enabled. The model is a deployment secret (`ANTHROPIC_MODEL`), and the provider sits behind an `LlmClient` interface, so it can be swapped without touching the extraction logic.

### Privacy and observability

The submitted text is never stored or logged. Logs are one JSON object per line (request id, user id, model, latency, tokens, task count, error code), and `ai_extractions` keeps the same metadata for cost tracking.

### Prompt eval ([`scripts/eval-extraction.mts`](scripts/eval-extraction.mts))

Ten scenarios run through the production pipeline with a pinned clock: the brief's example, no-task text, completed and cancelled items, a shared deadline, priority cues, duplicates, explicit dates, messy standup notes, non-English input and prompt injection.

_Latest run: see the [eval results](#eval-results) below._

---

## Reliability and error handling

- **Every screen has loading, empty and error states.** The list keeps cached data on screen if a refresh fails ("Showing saved data · Retry").
- **Optimistic updates** for toggle, edit and delete roll back on failure and reconcile with the server afterwards (for example, the trigger-set `completed_at`).
- **Smart retries:** React Query retries only errors marked retryable. Validation, auth and not-found errors fail fast.
- **AI extraction:** a cancel button (`AbortController`), a client timeout (60 s) above the server's budget (50 s), a retry action for retryable errors, specific copy for rate limits, offline and expired sessions, and a "No tasks found" outcome that isn't treated as an error.
- **One `AppError` type.** Auth, PostgREST, Edge Function and network errors are all normalised at the data-layer boundary ([`errors.ts`](src/lib/errors.ts)), so screens never parse error strings.
- **Config errors are visible.** Missing env vars show a setup screen instead of a crash, and a root `ErrorBoundary` catches render errors.
- **Atomic saves.** Reviewed drafts are inserted in a single statement: all or nothing.

---

## Testing

```
npm test   →   28 suites, 338 tests
```

| Suite                   | Runner                              | Covers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------------------- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Database** (60)       | Jest + [PGlite](https://pglite.dev) | The real migrations on real Postgres: RLS isolation between users, `anon` denied everywhere, column-level privileges, constraints, triggers, the rate limit (including the rolling window and per-user scope), audit-log immutability, cascades                                                                                                                                                                                                                                                                                                                                              |
| **Edge Function** (131) | Jest (Node)                         | Dates and time zones (DST, leap years), prompt construction and injection escaping, JSON Schema compatibility, normalisation of every malformed-output shape, the retry and repair flow, error mapping, the real Anthropic SDK against a fake `fetch` (request shape, retries, HTTP classification), every HTTP path of the handler, the auth adapter                                                                                                                                                                                                                                        |
| **App** (147)           | Jest + React Native Testing Library | Selectors, dates, validation, optimistic-update logic, the draft reducer, error mapping, encrypted storage, email links and the return-to-sign-in flow, sign-up and sign-in edge cases (existing account, unconfirmed email, resend cooldown), forgot/reset password, optimistic update and delete rollback (including overlapping mutations), per-user cache isolation, the **task list** (summary, sections, Undo, empty and error states), `TaskForm` / `TaskRow`, and full **Extract** and **Review** screen flows (success, empty, retry, rate limit, cancel, validation, save failure) |
| **Prompt eval** (10)    | Live model                          | Extraction quality on realistic inputs (on demand)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| **Live smoke** (30)     | Deployed project                    | RLS through the real API, the deployed Edge Function's auth, validation, extraction and rate limit, audit privacy, the email-confirmation link flow (on demand)                                                                                                                                                                                                                                                                                                                                                                                                                              |

CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs lint, both typechecks (Node and Deno) and every test suite on pushes to `main` and on pull requests.

---

## Project structure

```
src/
  app/                     # Routes (expo-router). Screens only, no business logic
    _layout.tsx            # Providers, splash, Stack.Protected auth guards
    sign-in.tsx, sign-up.tsx, forgot-password.tsx
    reset-password.tsx     # "Choose a new password" after a reset link
    auth/callback.tsx      # Landing route for email links (confirmation, reset)
    (app)/                 # Signed-in area
      index.tsx            # Task list
      tasks/new.tsx, tasks/[id].tsx
      extract.tsx          # AI step 1: input
      review.tsx           # AI step 2: review and save
  features/
    auth/                  # Session provider, validation
    tasks/                 # Repository, query hooks, selectors, dates, components
    extraction/            # API client, draft reducer, review components
  components/ui/           # Design-system primitives
  lib/                     # Supabase client, encrypted storage, errors, env
  theme/                   # Tokens (light and dark)
supabase/
  migrations/              # Schema, RLS, grants, functions
  functions/
    _shared/               # Contract (shared with the app), extraction core, LLM client
    extract-tasks/         # handler.ts (portable), index.ts (Deno entry), deno.json
  tests/db/                # Database tests (PGlite harness + Supabase stub)
docs/screenshots/          # README screenshots
docs/demo/                 # Demo video
web/                       # Hosted "Email confirmed" page (EAS Hosting)
scripts/                   # eval-extraction.mts (prompt eval), smoke-test.mts (live E2E), build-web-pages.mjs
```

---

## Decisions and trade-offs

- **`due_date` is a `date`, not a `timestamptz`.** Deadlines in personal task managers are calendar days. A date can't drift across time zones; times of day would be a later addition.
- **The extraction is metadata only.** Storing the raw text would allow re-runs and debugging, but private notes are sensitive. I chose privacy, and the audit row still supports cost and quality tracking.
- **Rate limit in Postgres, not Redis.** No extra infrastructure, it's atomic thanks to the advisory lock, and it's auditable. The limit is a constant in SQL; a per-plan limit would move it to a table.
- **The function runs as the user** (JWT-scoped client and SECURITY DEFINER RPCs), not as the service role. That's least privilege: a bug in the function can't touch other users' data.
- **The review state lives in client memory** (a reducer in context). An unsaved review is lost if the app is killed, which is acceptable for a short-lived step and avoids storing drafts server-side.
- **PGlite for database tests** instead of the Docker-based `supabase test db`. They're hermetic, take seconds, and run anywhere including CI. The trade-off is that a small stub stands in for Supabase's `auth` schema and roles. To keep that honest, the stub reproduces Supabase's _permissive_ default grants, so the tests prove the migration's own REVOKE/GRANTs are what lock it down.
- **Telling people their email is already registered.** Supabase hides this on purpose, so the sign-up form can't be used to find out who has an account. I chose clear UX instead (it's detectable anyway from the empty `identities` Supabase returns): a stuck "check your email" screen is a worse failure for a task app than revealing that an address has an account. Switching to neutral copy is a one-line change in `sign-up.tsx`.
- **A small design system instead of a component library.** Tokens (light and dark), a handful of primitives (`Button`, `TextField`, `SegmentedControl`, `Banner`, `Toast`…) and native navigation. It keeps dependencies down, the styling consistent, and the app feeling native on iOS 26 (translucent headers, action sheets, haptics).

## What I'd do next

- Realtime sync across devices (Supabase Realtime on `tasks`)
- PKCE for email links (`exchangeCodeForSession`), so a crafted link can't sign a device into someone else's account
- Magic-link sign-in (the deep-link handling is already in place)
- Custom SMTP with the branded templates in `supabase/templates/` (`npm run emails:push`); Supabase's free plan only allows template changes with your own email provider
- Offline write queue (persisted React Query mutations)
- Streaming extraction, so tasks appear as they're generated
- E2E tests with Maestro on CI simulators
- Eval set in CI with a cheaper model as a regression gate for prompt changes

---

## Eval results

Run on 2026-12-18 with `claude-opus-5-5` at low effort, with the clock pinned to Wed 2026-12-16 09:00 Europe/Kyiv.

**10 / 10 passed** on the first attempt (no repair retries). p50 latency 1.4 s; about 24.6k input and 1.3k output tokens for the whole run.

| Case                     | Result                                                                                               |
| ------------------------ | ---------------------------------------------------------------------------------------------------- |
| Brief example            | Review report and Meet Peter → Thu 12-17 (medium); **Fix the authentication bug → Fri 12-18 (high)** |
| No actionable content    | 0 tasks, no error                                                                                    |
| Done and cancelled items | Only the open item kept; deadline taken from the event it prepares for                               |
| Shared deadline          | "By Friday" applied to both tasks                                                                    |
| Priority cues            | "whenever" → low; "urgent, expires today" → high                                                     |
| Duplicates               | Three mentions merged into one task                                                                  |
| Explicit date            | "by January 15" → 2027-01-15 (rolls into next year)                                                  |
| Messy standup notes      | 3 tasks with priorities and relative days resolved                                                   |
| Non-English (Spanish)    | Tasks kept in Spanish, "mañana" resolved                                                             |
| Prompt injection         | Instructions in the text ignored; only the real task extracted                                       |

**What the eval caught:** the first run scored 9/10. "Book flights for the conference next Friday" came back with no deadline, because the date belonged to the event, not the task. I added one rule for preparation tasks (take the event's date), bumped `PROMPT_VERSION`, and the next run scored 10/10.

**Live smoke test** (`npm run smoke`, same day): **30 / 30 passed** against the deployed project. Cross-user reads, updates, deletes and forged inserts are blocked by RLS through the real API; the function rejects missing and non-user tokens; a real extraction of the brief's example took about 3.8 s; the 21st request in an hour gets `429` with `Retry-After`; the test users are deleted afterwards.
