# Issue Document: AuthProject

> From FRD v3.7 and the TDD that follows it (2026-12-30), in the F2018 issue document format.
>
> **2026-12-30:** the Stories' 27 sub-tasks are merged into 11 larger ones, each Story ends with its own testing
> sub-task, and there is one pull request per Story (two for the first), so less work waits for a
> review. `T-1` is one ticket with no sub-tasks. No work was dropped. Story points are now only
> 2, 3, 5, 8 or 13, and priorities are P1 or P2.
>
> The Stories also have new ids, as in FRD v3.7: one feature, F0001 Auth, with `F0001-US-1`, `F0001-US-2` (was
> `F0002-US-1`) and `F0001-US-3` (was `F0003-US-1`).
>
> **2026-12-29:** the work became 3 Tasks and 3 Stories, as in FRD v3.6.

## Start here

### What this project is

A website where people can **sign up** (with a code sent by email), **sign in**, **see and edit their profile**,
and **sign out**. It has three parts: the API (`apps/backend`), the website (`apps/frontend`) and shared rules
used by both (`packages/contracts`).

### How to read a ticket id

`F0001-US-2-ST-2-[FE]` means: feature **F0001** (Auth), user story **2** (sign in and out), sub-task **2**, website
work.

- `F0001` = Auth, the only feature · `US-1` = sign up · `US-2` = sign in and out · `US-3` = profile, as in the FRD
- `T` = Task · `US` = User Story · `ST` = Sub-task
- `[BE]` = API code · `[FE]` = website code · `[DB]` = database · `[Config]` = setup · `[Docs]` = documents ·
  `[QA]` = testing
- In a Story's Scope list, `ST-1` means sub-task 1 of that same Story; Tasks have no sub-tasks
- `FR-12` and `AC-15` point to a requirement and an acceptance check in `frd.md`; the three
  stories have the same ids as in the FRD
- Tasks exist only in this document; the FRD and TDD don't use them
- Test names such as `S6`, `U5` or `E2` come from `testplan.md`

### Words you'll see

| Word | Plain meaning |
| :--- | :------------ |
| Endpoint | One URL the API answers, such as `POST /api/auth/signup` |
| Session | The server's record that you are signed in; your browser holds it as the `sid` cookie |
| CSRF | A trick where another website sends a request as you; the CSRF check blocks it |
| Rate limit | A cap on how many tries per minute or hour, to stop guessing |
| Pending sign-up | A sign-up waiting for its email code; it becomes an account only after the code |
| Outbox and worker | Emails are first saved in a table (the outbox); a separate program (the worker) sends them |
| Migration | A script that changes the database tables to match the code |
| API test / E2E test | An API test calls the endpoint directly; an E2E test clicks through the website in a browser |
| Regression run | Running every test again to make sure nothing old broke |

### Every ticket on one page

Work top to bottom. The number at the end of a line is its story points.

```text
Epic: Auth
│
├── T-1  [Docs]   FRD, TDD and issue doc  (8)
├── T-2  [Config] Project setup and packages  (3) — done
├── T-3  [DB]     Database schema and migration  (5) — built, waiting for review
│
├── F0001-US-1  A visitor can sign up  (13) — built, waiting for review
│   ├── ST-1  [BE] Error handling, security checks and email sending  (13)
│   ├── ST-2  [BE] Endpoints to sign up and verify the emailed code  (13)
│   ├── ST-3  [FE] Site layout, error pages and shared form fields  (8)
│   ├── ST-4  [FE] Sign-up form and email code dialog  (5)
│   └── ST-5  [QA] Check the full sign-up, from form to verified account  (2)
│
├── F0001-US-2  A user can sign in and out  (8) — built, waiting for review
│   ├── ST-1  [BE] Endpoints to sign in and out, with safe sessions  (8)
│   ├── ST-2  [FE] Sign-in page, protected pages and sign-out button  (8)
│   └── ST-3  [QA] Check sign-in, session expiry and sign-out  (2)
│
└── F0001-US-3  A user can view and update their profile  (5) — built, waiting for review
    ├── ST-1  [BE] Endpoints to view and edit the profile  (3)
    ├── ST-2  [FE] Profile page with an edit form  (3)
    └── ST-3  [QA] Check the profile, then the whole project  (5)
```

Totals: 1 Epic · 3 Tasks · 3 Stories · 11 Sub-tasks.

## 1. Planning Context

- **Feature:** the whole of AuthProject: sign up, sign in & out, and the profile
- **Sources:** [`frd.md`](./frd.md) v3.8 · [`tdd.md`](./tdd.md). Change them only when absolutely needed, and get the
  change approved first
- **Goal:** a safe, simple account system: sign up with an emailed code, sign in, a profile, and sign out
- **Milestone:** TBD; no owners supplied, so owners are the team tags. The tickets are in the Jira project `AUTH`
- **Design reference:** the Whimsical board "Auth 3", and the pages listed in FRD §6.3
- **Assumptions:** it runs on localhost only; there is no staging or production (FRD §1.4)
- **Dependencies:** none on other teams. msajiba reviews every pull request into `main`
- **Story points:** only 2, 3, 5, 8 or 13. 2–3 easy · 5 moderate · 8 moderate but lengthy · 13 complex. A Story
  has its own size on this scale; it is not the sum of its sub-tasks, so don't add the two together
- **Priority:** P1 = other work waits on it, or it keeps accounts safe · P2 = needed, but nothing outside its own Story
  waits on it

## 2. Execution Strategy

### 2.1 Order of work

1. `T-1` FRD, TDD and issue doc — before the code they describe
2. `T-2` Project setup and packages, then `T-3` Database schema and migration
3. F0001-US-1: `ST-1` and `ST-2` for the API, then `ST-3` and `ST-4` for the website, then `ST-5` to test the Story
4. F0001-US-2: `ST-1` for the API, `ST-2` for the website, then `ST-3` to test the Story
5. F0001-US-3: `ST-1` for the API, `ST-2` for the website, then `ST-3` to test the Story and the whole project

### 2.2 Shared prerequisites

F0001-US-1 builds the pieces the other Stories reuse, because it is the first Story that needs them.

- `T-2` Project setup and packages — needed by every ticket with code
- `T-3` Database schema and migration — needed by every Story
- `F0001-US-1-ST-1` Error handling, security checks and email sending — needed by every endpoint
- `F0001-US-1-ST-3` Site layout, error pages and shared form fields — needed by every page

### 2.3 Branches and pull requests

One branch per Story, named on the Story. Sub-tasks are commits on that branch and need no review of their own; msajiba
reviews the pull request into `main`. There are four in all for the Stories:

| Pull request | Holds |
| :----------- | :---- |
| F0001-US-1, API | `F0001-US-1-ST-1`, `F0001-US-1-ST-2` |
| F0001-US-1, website | `F0001-US-1-ST-3` to `F0001-US-1-ST-5` |
| F0001-US-2 | `F0001-US-2-ST-1` to `F0001-US-2-ST-3` |
| F0001-US-3 | `F0001-US-3-ST-1` to `F0001-US-3-ST-3` |

**Work does not stop during a review.** Start the next piece on a new branch made from the one under review. If the
review asks for changes, make them on the reviewed branch and merge it into the new one.

The work already started for `T-3` and `F0001-US-1-ST-1` is on `backend/F0000-foundations`.

### 2.4 Testing posture

Testing happens twice:

1. **In each ticket.** API and E2E tests are written in the same ticket and pull request as the code.
2. **At the end of each Story.** Its last sub-task, `[QA]`, runs all the tests again, does the by-hand checks (the FRD
   marks them "Manual check") and goes through every AC of the Story. The Story is ready for approval only after that.

The last one, `F0001-US-3-ST-3`, also tests the whole project together.

### 2.5 Sprint goals

| Story | Reads as a sprint goal |
| :---- | :--------------------- |
| F0001-US-1 | A visitor can create an account by proving their email with a code |
| F0001-US-2 | A user can sign in, stay signed in safely, and sign out |
| F0001-US-3 | A user can see and edit their profile |

## 3. Epic

- **Jira:** [AUTH-1](https://scribeoishi.atlassian.net/browse/AUTH-1)
- **Title:** `Auth`
- **Description:** An email-and-password account system. A visitor signs up and confirms their email with a
  6-digit code, signs in, sees and edits their username and bio, and signs out. Underneath: one error shape,
  checks against requests from other websites, rate limits, and sessions that end by themselves. Resending a code,
  account lockout, remember me and an avatar menu are out of scope (FRD §1.8).

**Acceptance criteria:**

- [ ] All three Stories are released and passed by SQA
- [ ] A visitor can sign up, gets a 6-digit code by email, and the right code creates the account and profile once
- [ ] A user can sign in, and any failure shows the same "Invalid email or password."
- [ ] Private pages need sign-in; old, idle or replayed sessions stop working
- [ ] Sign out ends the session on the server, and other tabs follow
- [ ] A user can see and edit their username and bio; a taken username is refused
- [ ] Every error is one JSON shape, and changing requests from other websites are refused
- [ ] A broken backend or a wrong URL shows a friendly page

## 4. Issues

### 4.1 Tasks

### T-1-[Docs]: FRD, TDD and issue doc

- **Jira:** [AUTH-4](https://scribeoishi.atlassian.net/browse/AUTH-4) · **Type:** Task · **Priority:** P1 · **Story points:** 8
- **Status:** v3.5 of the FRD and TDD approved; v3.7 and this document waiting for review
- **Needed by:** every ticket

#### Summary

The three documents the work is built from. The FRD says what to build and how to check it, the TDD says how the API and
the database work, and the issue document turns both into these tickets. FRD v3.7 has one feature with
three stories, instead of ten stories in four features, and clears up a few unclear rules.

#### Prerequisites

- None — can start right away.

#### Scope

- `frd.md` v3.7: one feature, three user stories, FR-1 to FR-41 and AC-1 to AC-72
- `tdd.md`: overview, database schema (§3) and endpoints (§4)
- `issues.md`: one epic with its Tasks, Stories and Sub-tasks
- All three are in `apps/backend/docs`; the PDF copies stay local and out of git

#### FR / AC Traceability

| FR / BR | Backend AC | Frontend AC | Cross-cutting AC |
| :------ | :--------- | :---------- | :--------------- |
| — | — | — | — |

#### Implementation Steps

1. Group the FRD's stories into three, keeping every FR and AC number.
2. Point the TDD's endpoints at the new stories.
3. Write the tickets from both.
4. Get msajiba's review, then create the tickets in Jira and fill in the keys here.

#### Acceptance Criteria

- [x] FRD and TDD v3.5 approved by msajiba and merged
- [x] Every FR and AC belongs to a story, or to one of the three stories
- [x] The TDD's endpoints name the FRD v3.7 stories
- [x] Every FR and AC is covered by a ticket
- [ ] FRD v3.7, the TDD and this document approved by msajiba
- [x] Tickets created in Jira

#### Definition of Done

The three documents are approved and merged into `main`, and every ticket exists in Jira with its key filled in here.

**PR:** `<PR link>`

---

### T-2-[Config]: Project setup and packages

- **Jira:** [AUTH-7](https://scribeoishi.atlassian.net/browse/AUTH-7) · **Type:** Task · **Priority:** P1 · **Story points:** 3
- **Status:** done
- **Needed by:** every ticket with code

#### Summary

AuthProject is a monorepo (one repository holding several projects), run with Turborepo: the Express API
(`apps/backend`), the Next.js website (`apps/frontend`) and shared types and rules (`packages/contracts`). This ticket
sets up the repository, installs the packages the later tickets need (zod for checking data, react-hook-form for
forms, Playwright for tests), and starts the local Postgres database and Mailpit, a fake mail server that catches
emails.

#### Prerequisites

- None — can start right away.

#### Scope

- The npm workspaces and Turborepo scripts (`npm run dev:backend`, `npm run dev:frontend`)
- Packages: zod in all three projects; react-hook-form, its resolvers and Playwright in the frontend
- Postgres on port 5433 and Mailpit on 1025 (web 8025) with Docker Compose (FRD §6.10)
- TypeScript settings, and `.env` settings checked at start-up so a missing value fails loudly

#### Out of Scope

- The Playwright settings and test files, which come with the first tests (`F0001-US-1-ST-1`)

#### FR / AC Traceability

| FR / BR | Backend AC | Frontend AC | Cross-cutting AC |
| :------ | :--------- | :---------- | :--------------- |
| — | — | — | — |

#### Implementation Steps

1. Create the monorepo with its three workspaces and scripts.
2. Install the packages and set up TypeScript.
3. Start Postgres and Mailpit with Docker Compose.
4. Write `.env` and the settings check.

#### Acceptance Criteria

- [x] The three workspaces exist, and zod, react-hook-form and Playwright are installed
- [x] Docker Compose defines Postgres and Mailpit on the ports above
- [x] A missing setting stops the API with a clear message
- [ ] Works on a fresh clone with the steps in `backendplan.md` Step 1

#### Definition of Done

A new developer can clone the repo and start both services and both apps in a few minutes.

**PR:** `<PR link>`

---

### T-3-[DB]: Database schema and migration

- **Jira:** [AUTH-8](https://scribeoishi.atlassian.net/browse/AUTH-8) · **Type:** Task · **Priority:** P1 · **Story points:** 5
- **Status:** built and migrated to FRD v3.7, waiting for review
- **Needed by:** F0001-US-1, F0001-US-2, F0001-US-3

#### Summary

The project stores its data in six PostgreSQL tables: verified accounts, sessions, sign-ups waiting for their
code, the codes, profiles and the email outbox. This ticket describes the tables in Drizzle (the TypeScript
database library), connects to the database and creates the tables with a migration. The tables already exist, but
they follow an old FRD (v1.5), so this ticket also brings them up to date.

#### Prerequisites

- `T-2` Project setup and packages — the running Postgres database

#### Scope

- Six tables with their columns, unique rules, checks and indexes (TDD §3.1 to §3.6), and the database connection
- A new migration: drop `password_resets`, `users.password_changed_at`, the lockout columns, `remember_me`,
  `display_name` and `is_active`; add `username` and `bio` to `pending_signups`; make its `email` unique and
  `otp_codes.pending_signup_id` unique
- Seed: none. Accounts come from sign-up, and the tests make their own

#### Out of Scope

- The health check that queries the database (`F0001-US-1-ST-1`)

#### FR / AC Traceability

| FR / BR | Backend AC | Frontend AC | Cross-cutting AC |
| :------ | :--------- | :---------- | :--------------- |
| — | — | — | — |

No FR asks for tables directly; the FRD describes them in §6.8, and every Story's ACs depend on them.

#### Implementation Steps

1. Make the schema files match TDD §3 (`backendplan.md` Step 3 has the final files).
2. Run `db:generate` for the new migration and read the SQL it wrote.
3. Run `db:migrate` against the local database.

#### Acceptance Criteria

- [x] The database connection works from the API code
- [x] The six tables match TDD §3, and nothing from the old FRD is left
- [x] The new migration applies cleanly to the local database
- [x] Type check passes

#### Definition of Done

The local database holds the six tables of the current FRD, and the Stories can use them.

**PR:** `<PR link>`

---

### 4.2 Stories

### F0001-US-1: A visitor can sign up

- **Jira:** [AUTH-9](https://scribeoishi.atlassian.net/browse/AUTH-9) · **Type:** Story · **Priority:** P1 · **Story points:** 13
- **User Story:** F0001-US-1 (FRD §2) · **Depends on:** T-2, T-3
- **Branch:** `story/F0001-US-1-sign-up`

#### Summary

A visitor creates an account with an email, a password, a username and an optional bio, then types the 6-digit code
from their email. The account exists only once the code is right. As the first Story, it also builds what the later
ones reuse: the error format, the security checks, the email worker and the website's shared pieces.

#### Scope

- `ST-1` Error handling, security checks and email sending
- `ST-2` Endpoints to sign up and verify the emailed code
- `ST-3` Site layout, error pages and shared form fields
- `ST-4` Sign-up form and email code dialog
- `ST-5` Check the full sign-up, from form to verified account

#### Out of Scope

- Signing in after verifying (F0001-US-2)
- A **Resend** button for the code (later phase, FRD §1.8)

#### FR / AC Traceability

| FR | Backend AC | Frontend AC | Cross-cutting AC |
| :- | :--------- | :---------- | :--------------- |
| FR-1 to FR-3, FR-5 to FR-14, FR-27 to FR-34, FR-41 | AC-1, AC-2, AC-5 to AC-24 | AC-45 to AC-51 | AC-64, AC-65, AC-66 |

This Story also builds shared pieces that F0001-US-2 and F0001-US-3 use and prove: FR-4, FR-15, FR-17, FR-20, FR-21,
FR-27, FR-28 and FR-41. FR-9 (profile fields) also serves F0001-US-3.

#### Definition of Done

All sub-tasks done, every AC of the Story checked in `ST-5`, both pull requests approved and merged, then released and
passed by SQA.

**PR (API, `ST-1` and `ST-2`):** `<PR link>` · **PR (website, `ST-3` to `ST-5`):** `<PR link>`

---

#### F0001-US-1-ST-1-[BE]: Error handling, security checks and email sending

- **Jira:** [AUTH-12](https://scribeoishi.atlassian.net/browse/AUTH-12) · **Type:** Sub-task · **Parent:** F0001-US-1 · **Priority:** P1 · **Story points:** 13
- **Status:** built and tested, waiting for review
- **Needed by:** every endpoint, and `F0001-US-1-ST-3`

##### Summary

Everything the endpoints stand on: one JSON shape for every error, the security helpers, the checks every request
passes through, the "who is signed in?" endpoint, and the worker that sends emails.

##### Prerequisites

- `T-2` Project setup and packages
- `T-3` Database schema and migration

##### Scope

- **Errors and health:** error codes and messages, one error handler, strict body checks, `GET /api/health` (TDD §4.0,
  §4.1)
- **Security helpers:** tokens, hashes, argon2id passwords, cookies, safe return address (FRD §6.7, §6.8)
- **Request checks:** session loading and expiry, sign-in check, CSRF check, rate limiter (TDD §4.0, FRD §6.5)
- **Session endpoint:** `GET /api/auth/session` (TDD §4.2)
- **Emails:** the outbox, the send worker and the cleanup job (TDD §3.6, §4.9)
- **Clean-up:** remove code left from the old FRD (remember me, password reset, `csrf_anon`, lockout, `HIBP_ENABLED`)
- **Test setup:** the Playwright settings, `.env.test` and the test database (`testplan.md` Part 1)

##### FR / AC Traceability

| FR / BR | Backend AC | Frontend AC | Cross-cutting AC |
| :------ | :--------- | :---------- | :--------------- |
| FR-1 to FR-7, FR-15, FR-17, FR-20, FR-21, FR-27, FR-28 | AC-1, AC-2, AC-4, AC-5, AC-6 | — | AC-64, AC-65, AC-66, AC-69 |

##### Implementation Steps

1. Update the error codes and remove the old-FRD code.
2. Finish the security helpers, then the request checks and the session endpoint.
3. Add the outbox, the worker and the cleanup job.
4. Set up Playwright and write tests S0, S1, S4, S6, S7 and M1 to M3; build passes.

##### Acceptance Criteria

- [x] Health answers 200, or 503 JSON with the database stopped, and the API keeps running → AC-1, AC-66
- [x] Bad JSON, an unknown key, a too-large body and an unknown route get the one error shape → AC-64, AC-65
- [x] The session check answers a guest with 401, no cookie and no caching → AC-2, AC-69
- [x] A POST from a foreign website → 403 → AC-4
- [x] An email queued while Mailpit is down goes out later; a sent email keeps no code → AC-5, AC-6
- [x] API tests green; build passes

##### Definition of Done

Any endpoint can be added on top without writing its own error, security or email code.

---

#### F0001-US-1-ST-2-[BE]: Endpoints to sign up and verify the emailed code

- **Jira:** [AUTH-13](https://scribeoishi.atlassian.net/browse/AUTH-13) · **Type:** Sub-task · **Parent:** F0001-US-1 · **Priority:** P1 · **Story points:** 13
- **Needed by:** `F0001-US-1-ST-4`, F0001-US-2

##### Summary

Sign-up saves a "pending sign-up" and emails a 6-digit code. Verify checks that code and creates the account and its
profile, exactly once, without signing the user in.

##### Prerequisites

- `F0001-US-1-ST-1` Error handling, security checks and email sending

##### Scope

- Username and bio rules, shared with the website (TDD §4.0, FRD §6.4)
- `POST /api/auth/signup` (TDD §4.3)
- `POST /api/auth/verify-email` (TDD §4.4)
- The rate limits of both endpoints (FRD §6.5)

##### FR / AC Traceability

| FR / BR | Backend AC | Frontend AC | Cross-cutting AC |
| :------ | :--------- | :---------- | :--------------- |
| FR-6, FR-8 to FR-14 | AC-7 to AC-24 | — | AC-70 |

##### Implementation Steps

1. Add the username and bio rules to `packages/contracts`.
2. Build the sign-up endpoint.
3. Build the verify endpoint.
4. Write the U tests in `F0001-signup.api.spec.ts`, and a new one for an email that got an account before verify; build
   passes.

##### Acceptance Criteria

- [x] Bad input → 400 with field errors; messy fields are tidied → AC-7, AC-8, AC-9, AC-12, AC-13
- [x] A valid sign-up → 201, a code email, only hashes in the sign-up tables, no account yet → AC-10, AC-70
- [x] A taken email or username → 409; a 4th code email in one hour → 429 → AC-11, AC-14, AC-16
- [x] One waiting sign-up per email: a newer one replaces it → AC-15, AC-22
- [x] Wrong codes count down and the 5th ends the sign-up; expired ones start again → AC-17 to AC-20
- [x] The right code creates one account and profile, even on a double click → AC-21, AC-23, AC-24
- [x] API tests green; build passes

##### Definition of Done

Through curl, a sign-up and the code from Mailpit create an account with a profile.

---

#### F0001-US-1-ST-3-[FE]: Site layout, error pages and shared form fields

- **Jira:** [AUTH-14](https://scribeoishi.atlassian.net/browse/AUTH-14) · **Type:** Sub-task · **Parent:** F0001-US-1 · **Priority:** P1 · **Story points:** 8
- **Needed by:** every page

##### Summary

The shared website pieces: one way to call the API, one place that knows who is signed in, the header and footer, the
error pages, and the form fields every form uses.

##### Prerequisites

- `F0001-US-1-ST-1` Error handling, security checks and email sending — the session endpoint and the error shape

##### Scope

- Colours and fonts, the API client and the `useAuth` hook
- Header, footer and home page (FRD §6.3)
- The not-found page, `/service-unavailable` and the failed-call message (FRD §6.3, §6.6)
- Shared form fields, submit button and dialog, usable by keyboard and screen reader

##### Out of Scope

- The **Profile** and **Sign out** buttons (`F0001-US-2-ST-2`)

##### FR / AC Traceability

| FR / BR | Backend AC | Frontend AC | Cross-cutting AC |
| :------ | :--------- | :---------- | :--------------- |
| FR-29, FR-30, FR-31, FR-41 | — | AC-45, AC-46, AC-47 | — |

##### Implementation Steps

1. Add the colours, the API client and `useAuth`.
2. Add the header, footer, home page and error pages.
3. Add the shared form pieces.
4. Write E2E tests E1, E15 and E18; build passes.

##### Acceptance Criteria

- [x] A visitor on `/` sees the logo, **Sign in**, **Register** and the footer → AC-45
- [x] With the API down, a friendly message shows and `/service-unavailable` offers **Try again** → AC-46
- [x] An unknown URL shows the not-found page with a link home → AC-47
- [x] E2E tests green; no mock backend; build passes

##### Definition of Done

A new page can be built from shared pieces, and no failure shows a broken page.

---

#### F0001-US-1-ST-4-[FE]: Sign-up form and email code dialog

- **Jira:** [AUTH-15](https://scribeoishi.atlassian.net/browse/AUTH-15) · **Type:** Sub-task · **Parent:** F0001-US-1 · **Priority:** P1 · **Story points:** 5

##### Summary

The `/signup` page with its form, and the dialog that asks for the emailed code.

##### Prerequisites

- `F0001-US-1-ST-2` Endpoints to sign up and verify the emailed code
- `F0001-US-1-ST-3` Site layout, error pages and shared form fields

##### Scope

- The sign-up form, with each refusal shown where the visitor can act on it (FRD §6.3)
- The code dialog: wrong codes, "Wrong email? Go back", and carrying on after a page refresh

##### FR / AC Traceability

| FR / BR | Backend AC | Frontend AC | Cross-cutting AC |
| :------ | :--------- | :---------- | :--------------- |
| FR-32, FR-33, FR-34 | — | AC-48 to AC-51 | — |

##### Implementation Steps

1. Build the form and connect it to the sign-up endpoint.
2. Build the code dialog and connect it to the verify endpoint.
3. Write E2E tests E2 to E4; build passes.

##### Acceptance Criteria

- [x] Each refusal shows its message, and the button is disabled while waiting → AC-48
- [x] Typing the code from Mailpit lands on `/signin?verified=1` → AC-49
- [x] A wrong code, "Go back", Esc and a refresh behave as the FRD says → AC-50, AC-51
- [x] E2E tests green; no mock backend; build passes

##### Definition of Done

A visitor can finish sign-up in the browser on the local site.

---

#### F0001-US-1-ST-5-[QA]: Check the full sign-up, from form to verified account

- **Jira:** [AUTH-16](https://scribeoishi.atlassian.net/browse/AUTH-16) · **Type:** Sub-task · **Parent:** F0001-US-1 · **Priority:** P1 · **Story points:** 2
- **Needed by:** approval of F0001-US-1

##### Summary

The last check of the Story: everything a visitor needs to sign up is tested together, so the Story can be approved.

##### Prerequisites

- `F0001-US-1-ST-2` Endpoints to sign up and verify the emailed code
- `F0001-US-1-ST-4` Sign-up form and email code dialog

##### Scope

- Every API and E2E test written so far, run together
- The by-hand checks: database stopped, Mailpit stopped, backend stopped, the sign-up messages, nothing secret in logs
- The sign-up journey by hand, from `/signup` to `/signin?verified=1`

##### FR / AC Traceability

| FR / BR | Backend AC | Frontend AC | Cross-cutting AC |
| :------ | :--------- | :---------- | :--------------- |
| FR-1, FR-2, FR-3, FR-4, FR-6 to FR-14, FR-30 to FR-34 | AC-1, AC-2, AC-4 to AC-24 | AC-45 to AC-51 | AC-64, AC-65, AC-66, AC-69, AC-70 |

##### Implementation Steps

1. Run every test; fix what fails.
2. Do the by-hand checks and the journey.
3. Go through the Story's ACs one by one and note the result in the pull request.

##### Acceptance Criteria

- [x] All API and E2E tests green → AC-2, AC-4, AC-6 to AC-24, AC-45, AC-47, AC-49, AC-50, AC-51, AC-64, AC-65, AC-69
- [ ] The by-hand checks pass → AC-1, AC-5, AC-46, AC-48, AC-66, AC-70
- [ ] The sign-up journey works by hand
- [x] Type check, lint and production build pass

##### Definition of Done

Every AC of the Story is checked, and the Story is ready for approval.

---

### F0001-US-2: A user can sign in and out

- **Jira:** [AUTH-10](https://scribeoishi.atlassian.net/browse/AUTH-10) · **Type:** Story · **Priority:** P1 · **Story points:** 8
- **User Story:** F0001-US-2 (FRD §2) · **Depends on:** F0001-US-1, T-2, T-3
- **Branch:** `story/F0001-US-2-sign-in-out`

#### Summary

A user signs in with their email and password and returns to the page they came from. Private pages need sign-in. The
session ends by itself when it is old or unused, and a **Sign out** button ends it on the server. Every failed sign-in
looks the same, so nobody can tell which emails have accounts.

#### Scope

- `ST-1` Endpoints to sign in and out, with safe sessions
- `ST-2` Sign-in page, protected pages and sign-out button
- `ST-3` Check sign-in, session expiry and sign-out

#### Out of Scope

- Remember me, account lockout and the avatar menu (later phase, FRD §1.8)

#### FR / AC Traceability

| FR | Backend AC | Frontend AC | Cross-cutting AC |
| :- | :--------- | :---------- | :--------------- |
| FR-4, FR-15 to FR-23, FR-35 to FR-38 | AC-3, AC-4, AC-25 to AC-39 | AC-52 to AC-59 | AC-67 to AC-70 |

#### Definition of Done

All sub-tasks done, every AC of the Story checked in `ST-3`, the pull request approved and merged, then released and
passed by SQA.

**PR:** `<PR link>`

---

#### F0001-US-2-ST-1-[BE]: Endpoints to sign in and out, with safe sessions

- **Jira:** [AUTH-17](https://scribeoishi.atlassian.net/browse/AUTH-17) · **Type:** Sub-task · **Parent:** F0001-US-2 · **Priority:** P1 · **Story points:** 8
- **Needed by:** `F0001-US-2-ST-2`, F0001-US-3

##### Summary

Sign-in checks the email and password and creates a session, replacing this browser's old one. Sign-out deletes the
session, so a copied cookie stops working too. This ticket also tests the session and CSRF rules built in
`F0001-US-1-ST-1`, which need a signed-in user.

##### Prerequisites

- `F0001-US-1-ST-2` Endpoints to sign up and verify the emailed code — create the accounts that sign in

##### Scope

- `POST /api/auth/signin`, with session replacement (TDD §4.5)
- `POST /api/auth/signout` (TDD §4.6)
- Tests for session expiry, idle time and the CSRF token (TDD §4.0, §4.2)
- The rate-limit test suite, for sign-up, verify and sign-in (FRD §6.5)

##### FR / AC Traceability

| FR / BR | Backend AC | Frontend AC | Cross-cutting AC |
| :------ | :--------- | :---------- | :--------------- |
| FR-3, FR-4, FR-5, FR-15 to FR-23 | AC-3, AC-4, AC-25 to AC-39 | — | AC-67, AC-68, AC-69 |

##### Implementation Steps

1. Build the sign-in endpoint with session replacement.
2. Build the sign-out endpoint.
3. Write the I and O tests, S2, S3, S5, S8 and S9 in `F0002-session.api.spec.ts`, and a new one for sign-out with a key
   in the body and no session.
4. Write the rate-limit tests L1, L2 and L4, and a new one for sign-up; build passes.

##### Acceptance Criteria

- [x] Every failed sign-in gets the same answer in a similar time → AC-25, AC-26
- [x] Success sets a safe `sid` cookie, returns only a safe `redirect`, and keeps at most 10 sessions → AC-27 to AC-30,
  AC-68, AC-69
- [x] Replaced, expired and idle sessions stop working → AC-31, AC-32, AC-33
- [x] A signed-in change without this session's token, or from a foreign website → 403 → AC-3, AC-4, AC-34
- [x] Sign-out ends the session and any copy of its cookie; its edge cases answer as the TDD says → AC-35 to AC-39
- [x] Too many tries → 429 with `Retry-After` → AC-67
- [x] API and rate-limit tests green; build passes

##### Definition of Done

Through curl, a user can sign in and out, and old sessions stop working.

---

#### F0001-US-2-ST-2-[FE]: Sign-in page, protected pages and sign-out button

- **Jira:** [AUTH-18](https://scribeoishi.atlassian.net/browse/AUTH-18) · **Type:** Sub-task · **Parent:** F0001-US-2 · **Priority:** P1 · **Story points:** 8
- **Needed by:** `F0001-US-3-ST-2`

##### Summary

The `/signin` page, the guard that sends people to the right page, and the header's **Profile** and **Sign out**
buttons. Signing in or out in one tab updates the others.

##### Prerequisites

- `F0001-US-2-ST-1` Endpoints to sign in and out, with safe sessions
- `F0001-US-1-ST-3` Site layout, error pages and shared form fields

##### Scope

- `/signin` with its messages: wrong credentials, email verified, session expired, signed out (FRD §6.3)
- The page guard, and a first `/profile` page showing the signed-in email
- **Profile** and **Sign out** in the header; no private data left after sign-out; other tabs follow

##### Out of Scope

- The profile card and form (`F0001-US-3-ST-2`)

##### FR / AC Traceability

| FR / BR | Backend AC | Frontend AC | Cross-cutting AC |
| :------ | :--------- | :---------- | :--------------- |
| FR-16, FR-29, FR-35 to FR-38 | — | AC-52 to AC-59 | — |

##### Implementation Steps

1. Build the sign-in page.
2. Add the page guard, the first `/profile` page and the "session expired" message.
3. Add the sign-out button and keep other tabs in step.
4. Write E2E tests E5 to E8, E13 and E14; build passes.

##### Acceptance Criteria

- [x] Sign-in works, shows its messages, and sets a cookie that ends with the browser → AC-52, AC-53
- [x] `/profile` sends a visitor to sign in and back; signed-in users skip `/signin` and `/signup` → AC-54, AC-55
- [x] With the backend down, `/profile` shows `/service-unavailable` → AC-56
- [x] An expired session is explained, and the user returns to their page → AC-57
- [x] After sign-out, Back shows nothing private and other tabs switch too → AC-58, AC-59
- [x] E2E tests green; no mock backend; build passes

##### Definition of Done

A user can sign in, open a private page and sign out in the browser on the local site.

---

#### F0001-US-2-ST-3-[QA]: Check sign-in, session expiry and sign-out

- **Jira:** [AUTH-19](https://scribeoishi.atlassian.net/browse/AUTH-19) · **Type:** Sub-task · **Parent:** F0001-US-2 · **Priority:** P1 · **Story points:** 2
- **Needed by:** approval of F0001-US-2

##### Summary

The last check of the Story: signing in, staying signed in and signing out are tested together, so the Story can be
approved.

##### Prerequisites

- `F0001-US-2-ST-1` Endpoints to sign in and out, with safe sessions
- `F0001-US-2-ST-2` Sign-in page, protected pages and sign-out button

##### Scope

- Every API, E2E and rate-limit test written so far, including the sign-up ones
- The by-hand checks: sign-out with the database stopped, the cookie in DevTools, `/profile` with the
  backend stopped, nothing secret in the database or logs
- The journey by hand: sign in, open `/profile`, sign out, with a second tab open

##### FR / AC Traceability

| FR / BR | Backend AC | Frontend AC | Cross-cutting AC |
| :------ | :--------- | :---------- | :--------------- |
| FR-3, FR-4, FR-5, FR-15 to FR-23, FR-29, FR-35 to FR-38 | AC-3, AC-4, AC-25 to AC-39 | AC-52 to AC-59 | AC-67 to AC-70 |

##### Implementation Steps

1. Run every test; fix what fails.
2. Do the by-hand checks and the journey.
3. Go through the Story's ACs one by one and note the result in the pull request.

##### Acceptance Criteria

- [x] All API, E2E and rate-limit tests green → AC-3, AC-4, AC-25 to AC-39, AC-52, AC-54, AC-55, AC-57, AC-58, AC-59,
  AC-67, AC-68, AC-69
- [ ] The by-hand checks pass → AC-39, AC-53, AC-56, AC-70
- [ ] The journey works by hand, and sign-up still works
- [x] Type check, lint and production build pass

##### Definition of Done

Every AC of the Story is checked, and the Story is ready for approval.

---

### F0001-US-3: A user can view and update their profile

- **Jira:** [AUTH-11](https://scribeoishi.atlassian.net/browse/AUTH-11) · **Type:** Story · **Priority:** P2 · **Story points:** 5
- **User Story:** F0001-US-3 (FRD §2) · **Depends on:** F0001-US-1, F0001-US-2, T-2, T-3
- **Branch:** `story/F0001-US-3-profile`

#### Summary

A signed-in user opens `/profile`, sees their username and bio, and can change either one. A taken username is
refused, and a new one shows everywhere at once. As the last Story, it also holds the final test run of the whole
project.

#### Scope

- `ST-1` Endpoints to view and edit the profile
- `ST-2` Profile page with an edit form
- `ST-3` Check the profile, then the whole project

#### FR / AC Traceability

| FR | Backend AC | Frontend AC | Cross-cutting AC |
| :- | :--------- | :---------- | :--------------- |
| FR-24 to FR-26, FR-39, FR-40 | AC-40 to AC-44 | AC-60, AC-61 | AC-62, AC-63, AC-71, AC-72 |

It also uses FR-9 (profile fields) from F0001-US-1. Its last sub-task checks AC-62 to AC-72 again on the whole project.

#### Definition of Done

All sub-tasks done, every AC of the Story checked in `ST-3`, the pull request approved and merged, then released and
passed by SQA.

**PR:** `<PR link>`

---

#### F0001-US-3-ST-1-[BE]: Endpoints to view and edit the profile

- **Jira:** [AUTH-20](https://scribeoishi.atlassian.net/browse/AUTH-20) · **Type:** Sub-task · **Parent:** F0001-US-3 · **Priority:** P2 · **Story points:** 3
- **Needed by:** `F0001-US-3-ST-2`

##### Summary

One endpoint reads the signed-in user's profile and one changes it. Both take the user from the session, never from
the request.

##### Prerequisites

- `F0001-US-2-ST-1` Endpoints to sign in and out, with safe sessions — a signed-in user
- `F0001-US-1-ST-2` Endpoints to sign up and verify the emailed code — the profile rules, and the profiles it reads

##### Scope

- `GET /api/profile` (TDD §4.7)
- `PATCH /api/profile`, with its rate limit (TDD §4.8)

##### FR / AC Traceability

| FR / BR | Backend AC | Frontend AC | Cross-cutting AC |
| :------ | :--------- | :---------- | :--------------- |
| FR-9, FR-24, FR-25, FR-26 | AC-40 to AC-44 | — | AC-62, AC-63, AC-67 |

##### Implementation Steps

1. Build the read endpoint.
2. Build the edit endpoint.
3. Write the P tests in `F0003-profile.api.spec.ts`, and a new rate-limit test for edits; build passes.

##### Acceptance Criteria

- [x] A user reads their own profile; without a session → 401 → AC-40, AC-62
- [x] Only the fields sent change; an empty body or unknown key → 400 → AC-41, AC-42, AC-63
- [x] A taken username → 409; HTML in the bio is stored as text → AC-43, AC-44
- [x] The 31st edit in 15 minutes → 429 → AC-67
- [x] API and rate-limit tests green; build passes

##### Definition of Done

A signed-in user can read and edit their profile through curl.

---

#### F0001-US-3-ST-2-[FE]: Profile page with an edit form

- **Jira:** [AUTH-21](https://scribeoishi.atlassian.net/browse/AUTH-21) · **Type:** Sub-task · **Parent:** F0001-US-3 · **Priority:** P2 · **Story points:** 3

##### Summary

`/profile` shows the username and bio, and an **Edit** button turns them into a form.

##### Prerequisites

- `F0001-US-3-ST-1` Endpoints to view and edit the profile
- `F0001-US-2-ST-2` Sign-in page, protected pages and sign-out button — the `/profile` page

##### Scope

- The profile card, with the bio always shown as plain text
- The edit form: **Save changes** and **Cancel**, sending only what changed

##### FR / AC Traceability

| FR / BR | Backend AC | Frontend AC | Cross-cutting AC |
| :------ | :--------- | :---------- | :--------------- |
| FR-39, FR-40 | — | AC-60, AC-61 | — |

##### Implementation Steps

1. Build the profile card.
2. Build the edit form.
3. Write E2E tests E9 and E10; build passes.

##### Acceptance Criteria

- [x] The card shows the username and bio; a `<script>` bio shows as text → AC-60
- [x] A saved change is still there after a reload; a taken username shows under its field → AC-61
- [x] E2E tests green; no mock backend; build passes

##### Definition of Done

A user can see and edit their profile in the browser on the local site.

---

#### F0001-US-3-ST-3-[QA]: Check the profile, then the whole project

- **Jira:** [AUTH-22](https://scribeoishi.atlassian.net/browse/AUTH-22) · **Type:** Sub-task · **Parent:** F0001-US-3 · **Priority:** P1 · **Story points:** 5

##### Summary

The last check of this Story and of the project: the profile ACs, every test together, accessibility,
phone size, the rules that apply to every route, and the full journey by hand.

##### Prerequisites

- Every other ticket in this document

##### Scope

- The profile ACs, checked one by one
- Every API, E2E and rate-limit suite (`testplan.md`)
- Accessibility and the 375 px phone screen, on every page
- The rules for every route: error shape, cookies, no caching, nothing secret in logs, database down → 503
- The full journey by hand (FRD §3.7)

##### FR / AC Traceability

| FR / BR | Backend AC | Frontend AC | Cross-cutting AC |
| :------ | :--------- | :---------- | :--------------- |
| FR-9, FR-24 to FR-28, FR-39 to FR-41 | AC-40 to AC-44 | AC-60, AC-61 | AC-62 to AC-72 |

##### Implementation Steps

1. Write the quality tests E16 and E17 and fix what they find.
2. Run every suite, then do the by-hand checks.
3. Walk the full journey; fix or ticket any failure.
4. Go through the Story's ACs one by one and note the result in the pull request.

##### Acceptance Criteria

- [x] The profile can be viewed and edited as the FRD says → AC-40 to AC-44, AC-60, AC-61
- [x] No serious accessibility problems, and every page fits a 375 px screen → AC-71, AC-72
- [x] Every route follows the shared rules → AC-62 to AC-69
- [x] The logs and `sessionStorage` hold nothing secret → AC-70
- [ ] Every suite green; the full journey works by hand

##### Definition of Done

Every AC of the Story is checked and the whole project works end to end, so the Story is ready for approval.

---

## 5. Traceability

| Story | Tickets | FRs | ACs |
| :---- | :------ | :-- | :-- |
| F0001-US-1 A visitor can sign up | `F0001-US-1-ST-1` to `F0001-US-1-ST-5` · T-2, T-3 | FR-1 to FR-3, FR-5 to FR-14, FR-27 to FR-34, FR-41 | AC-1, AC-2, AC-5 to AC-24, AC-45 to AC-51, AC-64 to AC-66 |
| F0001-US-2 A user can sign in and out | `F0001-US-2-ST-1` to `F0001-US-2-ST-3` · F0001-US-1, T-2, T-3 | FR-4, FR-15 to FR-23, FR-35 to FR-38 | AC-3, AC-4, AC-25 to AC-39, AC-52 to AC-59, AC-67 to AC-70 |
| F0001-US-3 A user can view and update their profile | `F0001-US-3-ST-1` to `F0001-US-3-ST-3` · F0001-US-1, F0001-US-2, T-2, T-3 | FR-24 to FR-26, FR-39, FR-40 | AC-40 to AC-44, AC-60 to AC-63, AC-71, AC-72 |

41/41 FRs and 72/72 ACs covered. The FRD has no business rules (BRs), so the `FR / BR` columns list only FRs.

Proven in a different ticket from the one that builds it: **AC-3, AC-28 and AC-31 to AC-34**, and the signed-in half of
**AC-4**, check code from `F0001-US-1-ST-1` but need a signed-in user, so their tests are in `F0001-US-2-ST-1`.

## 6. Open Questions

None. Nothing blocks the build.

## 7. Release Checklist

- [x] The database is migrated to the current FRD (`T-3`)
- [ ] Postgres, Mailpit, the API, the worker and the website start from a fresh clone
- [x] Every API, E2E, rate-limit and quality suite is green (`F0001-US-3-ST-3`)
- [ ] The manual checks in the FRD (AC-1, AC-5, AC-39, AC-46, AC-48, AC-53, AC-56, AC-66, AC-70) are done by hand
- [x] No mock backend anywhere in the website
- [ ] Every Story is released and passed by SQA
- [ ] Every pull request is approved by msajiba and merged into `main`
- [x] Jira keys are filled in for every ticket (`T-1`)
