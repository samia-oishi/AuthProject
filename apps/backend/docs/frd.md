# Feature Requirement Document: AuthProject

**Version 3.8 · Status: Source of truth · Last updated: 2026-12-30**

This document describes what AuthProject must do. When this document and any other file disagree (a guide, a
comment, the code), **this document wins**, and the other file gets fixed.

It was built from:

- the Whimsical board **"Auth 3"** (flows 1–4, the database diagram, the endpoint table and the edge-case boxes);
- `backendplan.md` (built and verified against real containers), `frontendplan.md` and `testplan.md`;
- the review of version 2.0;
- the current state of the repository (§6.10).

**How to read the IDs.** The project is one feature, **F0001 Auth**, with three user stories. A story ID starts with the
feature: `F0001-US-2` is the second story of F0001. `FR-n` is a functional requirement and `AC-n` an acceptance
criterion; each of these series runs from 1 across the whole document. Every FR and AC belongs to one of the three
stories. A story has several parts, and each part has its own row in §2 and its own tables in §4 and §5. Version 3.7
changed some story IDs; §6.11 lists which old ID became which. A removed FR or AC ID is retired, never reused. The "§"
sign means "section", so "§6.4" means "go to section 6.4".

**Sections:**

1. Overview
2. User Stories
3. End-to-End Workflow
4. Functional Requirements
5. Acceptance Criteria
6. Detailed Summary

---

## 1. Overview

### 1.1 Summary

AuthProject is an email-and-password account system. It is a Next.js website on top of an Express API, with a
PostgreSQL database.

A visitor can:

- **sign up** with an email, a password and their profile (username, optional bio), and prove
  their email with a 6-digit code;
- **sign in**.

A signed-in user can:

- view and edit their **profile**;
- **sign out** of this browser.

Every email goes through an **outbox** and a separate worker, so a slow or broken mail server never breaks
a request.

### 1.2 Problem Statement

Most beginner auth systems leak information or break under pressure. They tell attackers which emails have
accounts, they keep sessions alive forever, they accept requests forged by other websites, and they fail when
the mail server is down. AuthProject exists to build an auth system **by hand** that does none of these things.
Each protection is written down here so it can be checked.

### 1.3 Goal

- Give a person a safe, simple account life cycle: sign up, sign in, a profile, and sign out.
- Never reveal at sign-in whether an email has an account (sign-up does, see §1.4).
- Keep every secret hashed, and every session revocable.
- Keep the product working when a dependency (the mail server) is down.

### 1.4 Non-Goals

- **No admin and no roles.** Only guests and signed-in users. No account can be disabled in this phase
  (see §1.8).
- **No social sign-in, no two-factor authentication, no magic links.**
- **Sign-up reveals that an account exists.** It answers `409 ACCOUNT_EXISTS`. This was chosen so a real
  user can be sent to "Sign in". It also says when a username is taken.
- **No multi-server setup.** Rate-limit counters live in memory and reset when the API restarts.
- **No production deployment.** It runs on localhost.
- Everything in §1.8 waits for a later phase.

### 1.5 Actors

| Actor | Role | Involvement |
|---|---|---|
| Visitor | Not signed in | Signs up, verifies email, signs in |
| User | Signed in | Views and edits their profile, signs out |
| Attacker | Hostile | Guesses passwords, probes emails, forges requests, replays cookies. Every story must hold against them |
| API (Express) | Internal system | Enforces every rule in this document |
| Email worker | Internal system | Sends the queued emails, retries failures, cleans up expired rows |
| Mail server (Mailpit locally) | External service | Delivers emails |

### 1.6 Feature

| Feature | Name | What it covers | Stories |
|---|---|---|---|
| F0001 | Auth | Sign up with a profile and an emailed code, sign in and out with a safe session, view and edit the profile | F0001-US-1, F0001-US-2, F0001-US-3 |

### 1.7 Key Terms

| Term | Meaning |
|---|---|
| Session | One signed-in browser. A row in `sessions`. The browser holds a random ID in the `sid` cookie, and the database stores only its hash |
| Rotation | Replacing a session with a brand-new one (new ID, new CSRF secret). It happens on sign-in |
| CSRF token | A value a signed-in browser gets from `GET /api/auth/session` (or the sign-in reply) and sends in the `X-CSRF-Token` header with every POST or PATCH. Other websites can't read it. Guests have none |
| Pending sign-up | A sign-up whose email code hasn't been typed yet. It is found by the `signup_token` cookie, never by email |
| OTP / code | A 6-digit, single-use code sent by email. It lives 10 minutes |
| Outbox | The `email_outbox` table. Requests queue emails there, and the worker sends them |

### 1.8 Later phase

These are out of scope for this phase. They were designed in earlier versions of this document and may come
back as new stories with new IDs.

| Item | Was | What it adds |
|---|---|---|
| Resend code | F0001-US-3 (v2.0) | A **Resend** button with a 60-second wait. Until then, a visitor who needs a new code signs up again |
| Account lockout | F0002-US-2 (v2.0) | 5 wrong passwords lock sign-in for 1, 2, 4… up to 60 minutes. Until then, the sign-in rate limits (§6.5) slow guessing |
| Avatar menu | F0002-US-4 (v2.0) | An avatar with initials and a keyboard menu. Until then, the header has plain **Profile** and **Sign out** buttons |
| Remember me | Part of F0002-US-1 (v2.0) | A 30-day session. Until then, every session lasts 12 hours (1 hour idle) and ends when the browser closes |
| Disabled accounts | FR-21 (v3.2) | An `is_active` flag an admin can turn off: sign-in is refused and all sessions end. Until then, there is no admin, so every account is active |
| Reset password, change password, delete account, device list | F0003, F0004, F0006, F0007 (v1.5) | Cut in version 2.0 |

---

## 2. User Stories

The feature F0001 Auth has three stories, each with several parts, built from top to bottom. The stories are in
**dependency order**: a story can start only once every story above it is built. Every acceptance criterion of a story
can be checked as soon as that story and the ones above it are built: nothing waits for a later story.

**Build rule:** a story is finished (backend, frontend and its tests) before the next story starts. The
numbered lines in each description are the user's own conditions. §4 turns them into functional
requirements (what the system must do), and §5 into testable acceptance criteria (how we prove it). Build status
is tracked in §6.10.

### F0001-US-1 — A visitor can sign up

The groundwork (health check, error shape, session check, email outbox, rate limits), the header, the footer and the
error pages are part of this story, because it is the first one that needs them. Later stories reuse them.

| Story | Part | Description | ACs | Serving FRs |
|---|---|---|---|---|
| F0001-US-1 | The site is reliable and safe underneath | **As a visitor, I want the site to handle errors, emails and my data with care, so I can trust it with my account.**<br>1. When something fails, I get a clear answer, and the site keeps running.<br>2. My code email arrives even if the mail server was down for a while.<br>3. Another website can't send requests in my name.<br>4. Guessing is slowed down, and my password and codes are never stored or logged in a readable form.<br>5. The site always knows whether I'm signed in. | AC-1, AC-2, AC-5, AC-6, AC-64, AC-65, AC-66 | FR-1, FR-2, FR-3, FR-5, FR-6, FR-7, FR-27, FR-28, FR-29, FR-41 |
| F0001-US-1 | I see a clear header and footer | **As a visitor, I want a consistent header and footer, so I always know where I am and where to start.**<br>1. The header shows the logo, **Sign in** and **Register**.<br>2. The footer is on every page. | AC-45 | FR-30 |
| F0001-US-1 | Errors are clear, never broken pages | **As anyone, I want a friendly page when something is wrong, so I know whether to wait or go elsewhere.**<br>1. Backend down: a "try again" message or page, not a crash.<br>2. Unknown URL: a "not found" page. | AC-46, AC-47 | FR-31 |
| F0001-US-1 | A visitor can sign up | **As a visitor, I want to create an account with my email, a password and my profile, so I can use the site.**<br>1. My email is cleaned up (spaces trimmed, lowercased).<br>2. My password must be 8–128 characters, and must not be my email. It is never trimmed.<br>3. I choose a username (3–30 characters, `a-z 0-9 _`). A bio is optional (up to 280 characters).<br>4. If my email already has an account, I'm told to sign in. If my username is taken, I'm told to pick another.<br>5. No account exists until I prove my email. If my code never arrives, I can sign up again in the same browser. | AC-7 to AC-16, AC-22, AC-48 | FR-8 to FR-12, FR-32 |
| F0001-US-1 | A visitor can verify their email with a code | **As a visitor, I want to type the 6-digit code from my email, so my account and profile are created.**<br>1. A wrong code tells me how many tries I have left. The 5th wrong code makes me start again.<br>2. The code lives 10 minutes, and the whole sign-up 30 minutes.<br>3. I must finish in the browser where I started.<br>4. After verifying, I'm sent to sign in. I'm not signed in automatically.<br>5. If I refresh the page, I can continue verifying. | AC-17 to AC-21, AC-23, AC-24, AC-49, AC-50, AC-51 | FR-13, FR-14, FR-32, FR-33, FR-34 |

### F0001-US-2 — A user can sign in and out

| Story | Part | Description | ACs | Serving FRs |
|---|---|---|---|---|
| F0001-US-2 | A visitor can sign in | **As a visitor, I want to sign in with my email and password, so I reach my account.**<br>1. Any failure shows the same message, "Invalid email or password.", which never says which part was wrong.<br>2. After signing in, I return to the page I came from, but only if it's a page on this site.<br>3. At most 10 browsers stay signed in; signing in on an 11th signs out the oldest.<br>4. Once signed in, every page knows my id, email and username, and the header no longer offers **Sign in** and **Register**.<br>5. After verifying my email, the sign-in page says so. An email I already typed at sign-up is kept. | AC-25 to AC-30, AC-52, AC-53, AC-67 | FR-3, FR-15 to FR-18, FR-27, FR-35, FR-41 |
| F0001-US-2 | Pages are only open to the right people | **As a user, I want private pages to need sign-in and sign-in pages to skip me when I'm signed in, so I never land on the wrong page.**<br>1. Signed out, opening `/profile` sends me to sign in, and then back to `/profile`.<br>2. Signed in, opening `/signin` or `/signup` sends me home.<br>3. If the backend is down, a private page shows the "try again" page.<br>4. `/profile` shows who I'm signed in as, and the header has a **Profile** button. | AC-54, AC-55, AC-56 | FR-36 |
| F0001-US-2 | My session stays safe while I'm signed in | **As a user, I want my session to end by itself when it's old or unused, so a forgotten browser isn't a risk.**<br>1. A session ends after 12 hours, or after 1 hour of inactivity, and when I close the browser.<br>2. A copied old session cookie stops working after I sign in again.<br>3. Signing in gives me a new CSRF token, and old tokens stop working.<br>4. If my session expired on a private page, I'm told so on the sign-in page.<br>5. Another website can't change anything in my name while I'm signed in. | AC-3, AC-4, AC-31 to AC-34, AC-57, AC-68, AC-69, AC-70 | FR-2, FR-4, FR-5, FR-19 to FR-21, FR-28, FR-29, FR-37 |
| F0001-US-2 | A user can sign out | **As a user, I want a **Sign out** button, so nobody can use my account from this browser.**<br>1. Signing out ends the session on the server, so a stolen copy of my cookie dies too.<br>2. Signing out twice is fine.<br>3. If signing out fails, I'm told and stay signed in, so I can retry.<br>4. After signing out, the sign-in page says so, and the Back button doesn't show my private data.<br>5. Signing out in one tab updates my other tabs.<br>6. Sign out has no options: it ends only this browser's session, and my other browsers stay signed in. | AC-35 to AC-39, AC-58, AC-59 | FR-22, FR-23, FR-38 |

### F0001-US-3 — A user can view and update their profile

The profile is created at sign-up (F0001-US-1), so every account has one.

| Story | Part | Description | ACs | Serving FRs |
|---|---|---|---|---|
| F0001-US-3 | A user can view their profile | **As a user, I want to see my profile, so I know what others see.**<br>1. `/profile` shows my username and bio.<br>2. Whatever is in my bio is shown as plain text. | AC-40, AC-60, AC-62 | FR-24, FR-25, FR-39 |
| F0001-US-3 | A user can edit their profile | **As a user, I want to change my profile, so it stays up to date.**<br>1. I can change one field or several, but not zero. The fields I don't send stay the same.<br>2. The same rules as at sign-up apply, and a taken username is refused.<br>3. The site shows my new username at once. | AC-41 to AC-44, AC-61, AC-63 | FR-2, FR-4, FR-5, FR-9, FR-24, FR-26 to FR-29, FR-40 |
| F0001-US-3 | Every page works for everyone | **As anyone, I want every page to work with a keyboard, a screen reader and a phone, so I can use the whole site.**<br>1. Every form can be used without a mouse, and errors are read out.<br>2. Every page fits a small screen. | AC-71, AC-72 | FR-41 |

**Note on cross-cutting criteria.** AC-62 to AC-72 (§5.3) cover many endpoints or pages. Each is listed once, under the
story where it can first be checked, and still applies to everything built after it.

---

## 3. End-to-End Workflow

This section follows each journey step by step, in story order (§3.0 applies to every story).

### 3.0 Every request (all stories)

1. **The browser talks only to the frontend** (`localhost:3000`). Next.js forwards every `/api/...` request
   to the API (`localhost:4000`).
2. **The API passes every request through the same chain:** security headers → JSON body (max 10 kB) →
   cookies → **session check** → **CSRF check** → rate limit → field validation → the endpoint's logic → reply.
   Any error, from any step, leaves as `{ error: { code, message, fields?, ... } }`.
3. **The session check** reads the `sid` cookie, hashes it and looks it up. It ends the session if:
   - the ID is unknown;
   - the absolute or idle time has passed.

   If the session is still good, it updates "last seen" (at most once a minute). It never refuses a
   request by itself. Routes that need a user refuse anonymous requests with `401 UNAUTHORIZED`.

4. **The CSRF check** runs on every POST and PATCH:
   - It refuses a foreign `Origin` header straight away. For a guest (sign up, verify email, sign in) this
     is the whole check: guests have no CSRF token.
   - With a session, it also requires an `X-CSRF-Token` header that matches the session's secret.
   - A failure answers `403 FORBIDDEN`.
5. **On every page load the frontend calls `GET /api/auth/session`** and learns who is signed in. This endpoint
   needs sign-in: a signed-in browser gets its user and the CSRF token for its next change; a guest gets
   `401 UNAUTHORIZED`, which the frontend reads as "not signed in".
6. **The frontend's `proxy.ts` guards pages** (from F0001-US-2): it keeps visitors off `/profile` and keeps users
   off the sign-in pages. The **API's `requireAuth`** is the real lock.

### 3.1 Emails are delivered (F0001-US-1)

1. **A request never sends email itself.** It adds an `email_outbox` row in the same transaction as its other
   writes, so the data and the email either both exist or neither does.
2. **The worker** (`npm run worker -w backend`) takes up to 10 due emails every 2 seconds and sends them:
   - **Sent** → the row is marked `sent`, and its payload (which held the code) is wiped to `{}`.
   - **Failed** → it retries after 30 s, 1 min, 2 min, then 4 min. After 5 attempts the row is marked
     `failed`.
   - **An email taken by a worker that crashed** → it is retried after 5 minutes.
   - **A code email whose code expired before sending** → it is not sent, and is marked `failed`.
3. **Every 10 minutes**, the worker deletes expired sessions, sign-ups and codes, and sent emails
   older than 7 days.

### 3.2 A visitor signs up (F0001-US-1)

1. **The visitor opens `/signup`** and types:
   - an email, a password and a password confirmation (the confirmation is checked in the browser only and
     never sent);
   - a username and, if they want, a bio.
2. **The API checks the input:**
   - email format, and password length (8–128);
   - the profile fields: the username is trimmed and lowercased and must match `a-z 0-9 _` (3–30) and not
     be reserved, an empty bio becomes nothing;
   - no unknown keys (a sent `role` is refused).
3. **If the email already has an account**, the API answers `409 ACCOUNT_EXISTS` and saves nothing. The
   page offers "Sign in instead". **If another account has the username**, in any letter case, the API
   answers `409 USERNAME_TAKEN` under the field. **If the password equals the email**, the API answers
   `400 BAD_REQUEST` under the password field. The checks run in this order, so someone who already has an
   account is told that first.
4. **If this email already got 3 code emails this hour**, the API answers `429`.
5. **The API hashes the password**, then, in **1 transaction**:
   - deletes this browser's previous pending sign-up;
   - saves the pending sign-up (30 minutes) with the password hash and the profile fields. There is at most
     one per email: if another browser has one waiting for this email, it is overwritten, so that browser's
     cookie and code stop working;
   - saves a hashed 6-digit code (10 minutes);
   - queues a `signup_otp` email.
6. **The API answers `201`** and sets the `signup_token` cookie.
7. **The page opens the code dialog:** "We sent a 6-digit code to alice@example.com". The email is kept in
   `sessionStorage`, so a refresh can show "Continue verifying".
8. **The worker sends the email** (§3.1).
9. **The visitor types the code.** The dialog submits by itself once 6 digits are in. The API finds the
   pending sign-up **through the cookie**, never through the email, and locks the row. Then:
   - **Wrong or expired code** → `400 WRONG_CODE` with `attemptsLeft` 4, 3, 2, 1.
   - **The 5th wrong code** → the pending row is deleted, the cookie is cleared, and the answer is
     `400 INVALID_OR_EXPIRED_CODE`, "Too many wrong codes. Please sign up again."
   - **No cookie or expired sign-up** → `400 INVALID_OR_EXPIRED_CODE`, "This sign up has expired. Please
     start again."
   - **Right code** → in 1 transaction, the `users` row is created with the stored password hash, and the
     `profiles` row with the stored fields. The pending row is deleted, the cookie is cleared, and the
     answer is `200 { redirect: '/signin' }`.
   - **The email got an account in the meantime** (a rare race: another browser signed up again right
     after this sign-up's account check) → the database's unique email rule refuses it, and the answer is
     `409 ACCOUNT_EXISTS`.
   - **Another account took the username in the meantime** → the database's unique username rule refuses
     it. The pending row is deleted, the cookie is cleared, and the answer is `409 USERNAME_TAKEN`, "That
     username was taken. Please sign up again."
10. **The page sends the visitor to `/signin?verified=1`**, with the banner "Email verified — please sign in".
    The visitor is **not** signed in automatically.

**Needing a new code.** There is no resend in this phase (§1.8). The visitor signs up again in the same
browser: the new sign-up replaces the old one, and its code replaces the old code. A sign-up for the same
email from another browser replaces it too: only the newest code works. The limit of 3 code emails
per hour per email still applies.

### 3.3 A visitor signs in (F0001-US-2)

1. **The visitor opens `/signin`.** If they were sent here, the page carries `?returnTo=`, `?verified=1`,
   `?expired=1`, `?signedOut=1` or `?email=`. They type their email and password.
2. **Any failure gives the same `401 INVALID_CREDENTIALS`**, "Invalid email or password.", in about the
   same time. This covers:
   - no such email (a dummy password check still runs, to match the timing);
   - a wrong password.
3. **If the password is right, the session is rotated:**
   - this browser's old session is deleted;
   - a new session is created with a new random ID and a new CSRF secret;
   - if the user now has more than 10 sessions, the oldest are deleted.
4. **The API answers `200 { user, csrfToken, redirect }`** and sets `sid`, with no `Max-Age`, so it ends when
   the browser closes. `redirect` is `returnTo` only if it is a safe path on this site; otherwise it is `/`.
5. **The frontend stores the new CSRF token** and updates the cached session. It tells other tabs
   "signed-in", then goes to `redirect`. **Sign in** and **Register** leave the header.

### 3.4 A session lives and ends (F0001-US-2)

1. **Every request touches "last seen"**, at most once a minute.
2. **A session ends** at its absolute end (12 hours) or after 1 hour idle. It also ends when the user
   signs out. The `sid` cookie ends when the browser closes.
3. **A request with an ended session is treated as anonymous**, and the `sid` cookie is cleared. On
   `/profile`, the frontend sends the user to `/signin?expired=1&returnTo=/profile`.

### 3.5 A user signs out (F0001-US-2)

1. **The user clicks Sign out** in the header. The frontend sends `POST /api/auth/signout` with an empty body
   (`{}`). There are no options: only this browser is signed out.
2. **If the browser isn't signed in**, the API answers `200` "Already signed out." No CSRF token is needed.
3. **The API deletes this session's row first.**
   - If the database is down → `503`, and the cookie is **kept** so the user can retry. The page shows
     "Couldn't sign out, try again".
   - Otherwise the cookie is cleared, and the answer is `200 { message }`. The user's other browsers stay
     signed in.
4. **The frontend clears all cached user data** and forgets the CSRF token (a guest needs none). It tells other tabs
   "signed-out" and goes to `/signin?signedOut=1`. The Back button can't show private data, because every
   private response is `no-store` and the proxy redirects.

### 3.6 A user views and edits their profile (F0001-US-3)

1. **`/profile` loads the profile** (`GET /api/profile`) and shows the username and bio. The
   bio is always shown as plain text.
2. **Edit** (`PATCH /api/profile`) sends only the fields that changed, at least 1. The fields not sent stay
   the same. The same cleanup and checks as at sign-up apply. A taken username, in any letter case →
   `409 USERNAME_TAKEN` under the field.
3. **After a save**, the page refreshes the session, so the new username shows everywhere.

### 3.7 The full journey (used as the final walkthrough)

Sign up with a profile → read the code in Mailpit → verify → sign in → view the profile → edit the bio → sign
out → sign in again.

---

## 4. Functional Requirements

Each requirement says what the system must do, in the form **WHEN / WHILE / IF … THEN the system must …**, followed
by numbered details, **WHY** it matters, and an _EXAMPLE_. Requirements are split by layer, then grouped by the story
they serve and the part of it, in story order. A requirement that serves several stories sits once, under its
lowest-numbered story; its **User Story** column names every story it serves. **Verified By** lists the acceptance
criteria (§5) that prove it.

### 4.1 Backend FRs (API & Data)

#### Serving F0001-US-1 (Sign up) — The site is reliable and safe underneath

| ID | Requirement | User Story | Verified By |
|---|---|---|---|
| FR-1 | **Health check**<br>WHEN `GET /api/health` is called, the system must answer 200 `{ status: 'ok' }` if it can reach the database, and 503 `SERVICE_UNAVAILABLE` if it cannot.<br>1. The check runs a real query, not just a process ping.<br>2. It needs no session and no CSRF token.<br>WHY: A health check that only proves the process is alive would report "ok" while every real request fails.<br>_EXAMPLE: Postgres is stopped → `GET /api/health` returns 503 as JSON, and the API process is still running._ | F0001-US-1 | AC-1 |
| FR-2 | **Safe failure and one error shape**<br>IF a request fails for any reason, THEN the system must answer with JSON in the shape `{ error: { code, message, fields?, attemptsLeft?, retryAfter? } }` and keep running.<br>1. Database unreachable → 503 `SERVICE_UNAVAILABLE`.<br>2. Malformed JSON → 400 `BAD_REQUEST`, with no `fields`. Body over 10 kB → 413 `PAYLOAD_TOO_LARGE`. Unknown route → 404 `NOT_FOUND`.<br>3. Every body is checked strictly: an unknown key gives 400 `BAD_REQUEST`, with `fields` naming each bad field.<br>4. A client mistake never produces a 500, and a stack trace never reaches the response.<br>WHY: The frontend reacts to `code`, so one predictable shape keeps every page's error handling the same.<br>_EXAMPLE: `POST /api/auth/signin` with the body `{"email":` → 400 `BAD_REQUEST`, not a crash._ | F0001-US-1, F0001-US-2, F0001-US-3 | AC-1, AC-64, AC-65, AC-66 |
| FR-3 | **Session check**<br>WHEN `GET /api/auth/session` is called, the system must say who is signed in and hand them their CSRF token. It needs sign-in.<br>1. Signed in → 200 `{ user: { id, email, username }, csrfToken }`.<br>2. A guest (no session, or one that has ended) → 401 `UNAUTHORIZED`. Nothing is created for a guest: no token and no cookie. The frontend reads this 401 as "not signed in", not as an error.<br>3. The answer always carries `Cache-Control: no-store`.<br>WHY: Every page load asks this one question, so it must be cheap, uncached and never wrong.<br>_EXAMPLE: A brand-new browser gets 401 and no cookie._ | F0001-US-1, F0001-US-2 | AC-2, AC-30, AC-69 |
| FR-5 | **Foreign origin refused**<br>IF a changing request carries an `Origin` header that is not this site's, THEN the system must refuse it with 403 `FORBIDDEN`, signed in or not, even when its token is valid.<br>1. Browsers always send `Origin` on a cross-site POST, and a page can't change it. A request with no `Origin` (curl, not a browser) is allowed.<br>WHY: Guests have no CSRF token, so this check is what stops another website from signing a visitor up or in (login CSRF). For signed-in users it is a second, independent check in case a token leaks.<br>_EXAMPLE: A sign-up posted from `https://evil.example` → 403._ | F0001-US-1, F0001-US-2, F0001-US-3 | AC-4 |
| FR-6 | **Email outbox**<br>WHEN the system needs to send an email, it must write it to the outbox in the same transaction as the change that caused it, and a worker must send it later.<br>1. The user's request succeeds even if the mail server is down.<br>2. A failed send is retried with a growing delay (`next_attempt_at`).<br>3. Once the mail server is back, the email goes out.<br>WHY: Sending inside the request would make sign-up fail whenever the mail server hiccups.<br>_EXAMPLE: Mailpit is stopped, a visitor signs up → 201; the code arrives once Mailpit starts again._ | F0001-US-1 | AC-5 |
| FR-7 | **Codes leave no trace**<br>WHEN an email that contains a code is sent, the system must empty its stored payload, and IF the code has already expired, THEN it must not send it at all.<br>1. After a send, the outbox row is `sent` with payload `{}`.<br>2. A code past its expiry is marked `failed` and never sent.<br>WHY: A database leak must not expose codes, and an email with a dead code only confuses the user.<br>_EXAMPLE: A `signup_otp` row whose code expired while the mail server was down ends as `failed`, unsent._ | F0001-US-1 | AC-6 |
| FR-27 | **Rate limits**<br>IF a limit in §6.5 is exceeded, THEN the system must answer 429 `RATE_LIMITED` with a `Retry-After` header and `retryAfter` in the body.<br>1. Limits are counted per IP, email, cookie or user, as §6.5 lists.<br>2. All limits are multiplied by `RATE_LIMIT_MULTIPLIER` (100 in tests).<br>WHY: Without a lockout (§1.8), the sign-in limits are what slows password guessing.<br>_EXAMPLE: The 21st sign-in from one IP within 15 minutes → 429._ | F0001-US-1, F0001-US-2, F0001-US-3 | AC-67 |
| FR-28 | **Secrets stay secret**<br>WHILE the system stores or sends anything sensitive, it must protect it.<br>1. Passwords only as argon2id hashes. Session IDs, codes and tokens only as hashes, with one exception: the outbox row holds the plain code until its email is sent (FR-7), because the worker has to write it in the email.<br>2. Every cookie: HttpOnly, Secure (localhost allowed), SameSite=Lax, and the Path from §6.7. Clearing uses the same attributes.<br>3. Every auth and profile response: `Cache-Control: no-store`.<br>4. No log line prints a password, code, token, cookie or body.<br>WHY: A code from an unsent email is no use alone: it works for 10 minutes, and only with the `signup_token` cookie, which is stored as a hash.<br>_EXAMPLE: Nobody can sign in, or finish a sign-up, with what a database dump shows._ | F0001-US-1, F0001-US-2, F0001-US-3 | AC-68, AC-69, AC-70 |

#### Serving F0001-US-1 (Sign up) — A visitor can sign up

| ID | Requirement | User Story | Verified By |
|---|---|---|---|
| FR-8 | **Email and password rules**<br>WHEN an email or a new password is submitted, the system must clean and check it before anything is saved.<br>1. Email: spaces trimmed, lowercased, and a valid address.<br>2. Password: 8–128 characters, never trimmed, and not equal to the email.<br>3. A failing field returns 400 `BAD_REQUEST` with a message in `fields`, and nothing is saved.<br>WHY: Bad input is stopped before anything is saved, and the password rules make guessing hard.<br>_EXAMPLE: `"  Alice@Example.com "` is stored as `alice@example.com`; the password `"alice@example.com"` → "Your password must not be your email address."_ | F0001-US-1 | AC-7, AC-8, AC-9 |
| FR-9 | **Profile fields**<br>WHEN profile fields are submitted, at sign-up or on edit, the system must clean and check them before anything is saved.<br>1. Username: required, 3–30 characters, `a-z 0-9 _`, trimmed and lowercased, not reserved (§6.4).<br>2. Bio: optional, spaces at the ends trimmed, up to 280 characters; empty or only spaces becomes `null`. Stored and shown as plain text, never as HTML.<br>3. A failing field returns 400 `BAD_REQUEST` with a message in `fields`, and nothing is saved.<br>_EXAMPLE: `" Alice_01 "` → `"alice_01"`; `"admin"` → "That username is not available."_ | F0001-US-1, F0001-US-3 | AC-12, AC-13, AC-42, AC-44 |
| FR-10 | **Pending sign-up**<br>WHEN a new email signs up with valid fields, the system must hold a pending sign-up, email a 6-digit code, and create no account yet.<br>1. Answer 201 `{ message, next: 'verify-email' }`.<br>2. Set the `signup_token` cookie: HttpOnly, `Path=/api/auth`, `Max-Age=1800`.<br>3. Store only hashes of the password, the code and the token. Keep the cleaned profile fields with the pending sign-up. Queue a `signup_otp` email.<br>4. At most one pending sign-up per email (unique). Signing up again, in the same browser or another one, replaces the pending row and its code, so only the newest code works.<br>WHY: An account that nobody verified must never exist, or anyone could claim someone else's email. One row per email keeps one code alive, and nobody can hold an email by starting a sign-up and leaving it.<br>_EXAMPLE: Browser A signs up, then browser B signs up with the same email; A's code stops working and B's code verifies._ | F0001-US-1 | AC-10, AC-15, AC-22 |
| FR-11 | **Email or username already taken**<br>IF the email already has an account, or another account has the username in any letter case, THEN the system must refuse the sign-up and create no pending sign-up.<br>1. Email → 409 `ACCOUNT_EXISTS`.<br>2. Username → 409 `USERNAME_TAKEN` "That username is taken.", with `fields.username`.<br>_EXAMPLE: Bob owns `alice_01`; a visitor signs up with `ALICE_01` → 409 `USERNAME_TAKEN`._ | F0001-US-1 | AC-11, AC-14 |
| FR-12 | **Code emails per email address**<br>IF 3 code emails have already gone to one email address in the last hour, THEN the system must refuse a 4th sign-up for it with 429 `RATE_LIMITED`.<br>WHY: Signing up again is how a visitor gets a new code, so this stops the site being used to flood someone's inbox.<br>_EXAMPLE: 3 sign-ups for one email, then a 4th → 429._ | F0001-US-1 | AC-16 |

#### Serving F0001-US-1 (Sign up) — A visitor can verify their email with a code

| ID | Requirement | User Story | Verified By |
|---|---|---|---|
| FR-13 | **Code check**<br>WHEN a code is sent to `POST /api/auth/verify-email`, the system must check it against the pending sign-up of this browser's `signup_token`.<br>1. A wrong code → 400 `WRONG_CODE` with `attemptsLeft` (4, 3, 2, 1).<br>2. The 5th wrong code → 400 `INVALID_OR_EXPIRED_CODE`; the pending row is deleted and the cookie cleared.<br>3. A code older than 10 minutes counts as a wrong try.<br>4. A sign-up older than 30 minutes, or a browser with no `signup_token` → 400 `INVALID_OR_EXPIRED_CODE` "This sign up has expired. Please start again."<br>WHY: Five tries at a 6-digit code make guessing hopeless; tying the code to the cookie stops it being used from another browser.<br>_EXAMPLE: The 3rd wrong code returns `attemptsLeft: 2`._ | F0001-US-1 | AC-17, AC-18, AC-19, AC-20 |
| FR-14 | **Account and profile creation**<br>WHEN the right code is sent, the system must create the account and its profile exactly once, in one transaction, and must not sign the user in.<br>1. Answer 200 `{ message, redirect: '/signin' }`, delete the pending row, and clear the cookie.<br>2. No `sid` cookie is set.<br>3. Two verifies racing for one email or one browser produce exactly one account; the loser gets 409 `ACCOUNT_EXISTS` or 400.<br>4. If another account took the username after sign-up → 409 `USERNAME_TAKEN` "That username was taken. Please sign up again."; nothing is created, the pending row is deleted and the cookie cleared.<br>WHY: Making the user sign in once proves they know the password they just chose.<br>_EXAMPLE: The same right code sent twice at the same moment → one 200, one 400, one account with one profile._ | F0001-US-1 | AC-21, AC-23, AC-24 |

#### Serving F0001-US-2 (Sign in & out) — A visitor can sign in

_Also served by FR-3 (Session check) and FR-27 (Rate limits), listed under F0001-US-1._

| ID | Requirement | User Story | Verified By |
|---|---|---|---|
| FR-15 | **One answer for every failed sign-in**<br>WHEN `POST /api/auth/signin` fails, the system must answer 401 `INVALID_CREDENTIALS` "Invalid email or password." with an identical body, whatever the reason.<br>1. An unknown email and a wrong password look the same.<br>2. An unknown email still spends the time of a password check, so response times don't reveal which emails exist.<br>WHY: Any difference would let an attacker list the site's users.<br>_EXAMPLE: The median response time for an unknown email is within about 2× of a wrong password._ | F0001-US-2 | AC-25, AC-26 |
| FR-16 | **Session on sign-in**<br>WHEN the credentials are right, the system must create a session and set the `sid` cookie.<br>1. Answer 200 `{ user, csrfToken, redirect }`. The session ID is never in the body, and only its hash is stored.<br>2. `sid` is HttpOnly, Secure, SameSite=Lax, `Path=/`, with no `Max-Age`, so it ends with the browser.<br>3. The session's `expires_at` is 12 hours from now.<br>_EXAMPLE: After sign-in, DevTools shows the `sid` expiry as "Session"._ | F0001-US-2 | AC-27, AC-53, AC-68 |
| FR-17 | **Safe return address**<br>WHEN sign-in succeeds, the system must return `redirect` set to `returnTo` only if it is a path on this site; otherwise to `/`.<br>WHY: An open redirect would let a phishing link send users to a fake site straight after a real sign-in.<br>_EXAMPLE: `returnTo=//evil.com` → `redirect: '/'`; `returnTo=/profile?tab=security` is kept._ | F0001-US-2 | AC-28 |
| FR-18 | **At most 10 sessions**<br>IF a user signs in while 10 sessions already exist, THEN the system must delete the oldest so exactly 10 remain.<br>_EXAMPLE: The 11th browser signs in → the 1st is signed out._ | F0001-US-2 | AC-29 |

#### Serving F0001-US-2 (Sign in & out) — My session stays safe while I'm signed in

_Also served by FR-5 (Foreign origin refused) and FR-28 (Secrets stay secret), listed under F0001-US-1._

| ID | Requirement | User Story | Verified By |
|---|---|---|---|
| FR-4 | **CSRF token on every signed-in change**<br>WHEN a POST or PATCH request arrives with a valid session, the system must refuse it with 403 `FORBIDDEN` unless its `X-CSRF-Token` header matches the session's secret.<br>1. The secret belongs to the session. Every sign-in creates a new one, so a token from an earlier session stops working.<br>2. A guest request (no session) needs no token: FR-5 protects it.<br>3. A refused request changes nothing.<br>WHY: Cookies are sent automatically by the browser; a token that only this site can read proves the request came from this site.<br>_EXAMPLE: A token copied from browser A and sent from browser B → 403 `FORBIDDEN`._ | F0001-US-2, F0001-US-3 | AC-3, AC-34 |
| FR-19 | **New session on every sign-in**<br>WHEN a browser that already has a session signs in, the system must delete the old session and create a new one.<br>1. Replaying the old `sid` value is treated as anonymous, and its cookie is cleared.<br>2. The new session has a new CSRF secret (FR-4).<br>WHY: Stops session fixation: a cookie planted before sign-in is useless after it.<br>_EXAMPLE: The `sid` copied before sign-in is anonymous afterwards._ | F0001-US-2 | AC-31, AC-34 |
| FR-20 | **Session expiry**<br>WHILE a session exists, the system must end it once it passes its absolute or idle limit.<br>1. Absolute: 12 hours. Idle: 1 hour.<br>2. An ended session is anonymous and its row is deleted.<br>_EXAMPLE: A session last used 61 minutes ago → anonymous._ | F0001-US-2 | AC-32 |
| FR-21 | **Cheap activity tracking**<br>WHEN a signed-in request arrives, the system must update the session's `last_seen_at` at most once a minute.<br>WHY: Writing on every request would load the database for no gain.<br>_EXAMPLE: 2 requests 10 seconds apart → 1 update._ | F0001-US-2 | AC-33 |

#### Serving F0001-US-2 (Sign in & out) — A user can sign out

| ID | Requirement | User Story | Verified By |
|---|---|---|---|
| FR-22 | **Sign out**<br>WHEN `POST /api/auth/signout` is called, the system must end this browser's session.<br>1. The body is empty (`{}`). There are no options: only this session ends.<br>2. Answer 200 "You are signed out." The cookie is cleared with the same attributes it was set with.<br>3. The session row is deleted, so a copied cookie dies too.<br>_EXAMPLE: Signed in on 2 browsers, one signs out → that browser is anonymous, and the other stays signed in._ | F0001-US-2 | AC-35, AC-39 |
| FR-23 | **Sign-out edge cases**<br>IF sign-out is called in an unusual state, THEN the system must answer predictably.<br>1. No session, no CSRF header and an empty body (`{}`) → 200 "Already signed out."<br>2. A valid session still needs the CSRF token; without it → 403, and the session is untouched.<br>3. Any key in the body → 400 `BAD_REQUEST`, with or without a session. `GET` → 404 (POST only).<br>4. Database down → 503, and the cookie is **not** cleared, so the user can retry.<br>WHY: Signing out twice must be harmless, but a link must never sign anyone out.<br>_EXAMPLE: `<img src="/api/auth/signout">` on another site does nothing._ | F0001-US-2 | AC-36 to AC-39 |

#### Serving F0001-US-3 (Profile) — A user can view their profile

| ID | Requirement | User Story | Verified By |
|---|---|---|---|
| FR-24 | **Profile routes need a session**<br>WHEN a request reaches `/api/profile`, the system must refuse it with 401 `UNAUTHORIZED` unless it has a valid session.<br>1. The user ID always comes from the session, never from the body, URL or headers.<br>2. A refused request saves nothing.<br>_EXAMPLE: `PATCH /api/profile` with `{ "userId": "…" }` → 400; it can never edit another user._ | F0001-US-3 | AC-62, AC-63 |
| FR-25 | **Read profile**<br>WHEN `GET /api/profile` is called, the system must return the user's profile.<br>1. 200 `{ profile: { username, bio, createdAt, updatedAt } }`.<br>2. Every account has a profile, made at sign-up (FR-14).<br>_EXAMPLE: Right after the first sign-in, the profile holds the fields typed at sign-up._ | F0001-US-3 | AC-40 |

#### Serving F0001-US-3 (Profile) — A user can edit their profile

_Also served by FR-9 (Profile fields), listed under F0001-US-1, and FR-24 (Profile routes need a session), listed under "A user can view their profile"._

| ID | Requirement | User Story | Verified By |
|---|---|---|---|
| FR-26 | **Edit profile**<br>WHEN `PATCH /api/profile` is called, the system must change only the fields sent.<br>1. Success → 200 `{ profile }`. The fields not sent stay the same.<br>2. At least 1 of the 2 fields (`username`, `bio`); `{}` or an unknown key → 400, and nothing changes.<br>3. A username another account has, in any case → 409 `USERNAME_TAKEN`.<br>4. The new username shows in `GET /api/auth/session`.<br>_EXAMPLE: `{ "bio": "Hi" }` changes the bio and leaves the username as it was._ | F0001-US-3 | AC-41 to AC-44 |

### 4.2 Frontend FRs (UI & User Interactions)

#### Serving F0001-US-1 (Sign up) — The site is reliable and safe underneath

| ID | Requirement | User Story | Verified By |
|---|---|---|---|
| FR-29 | **Session state in the browser**<br>WHEN any page loads, the system must ask `GET /api/auth/session` and use the answer everywhere.<br>1. A 401 answer means "not signed in" (a guest). The answer is cached in one place (React Query) and refetched when the tab regains focus.<br>2. When signed in, every changing request sends the `csrfToken` as `X-CSRF-Token`, with cookies included.<br>3. While the answer is unknown, nothing that depends on it is shown: the header shows neither **Sign in** nor **Sign out**.<br>_EXAMPLE: Signing out in tab A changes tab B's header when tab B gets focus._ | F0001-US-1, F0001-US-2, F0001-US-3 | AC-59 |
| FR-41 | **Accessible and mobile-friendly**<br>WHILE any page or dialog is shown, the system must work by keyboard and screen reader and fit a small screen.<br>1. Labels are tied to inputs. Errors use `aria-invalid` and `aria-describedby`, and focus moves to the first error.<br>2. No serious accessibility violations on `/`, `/signin`, `/signup`, `/profile`.<br>3. Fits a 375 px wide screen with no horizontal scroll.<br>_EXAMPLE: Submitting an empty sign-in form moves focus to the email field._ | F0001-US-1, F0001-US-2, F0001-US-3 | AC-71, AC-72 |

#### Serving F0001-US-1 (Sign up) — I see a clear header and footer

| ID | Requirement | User Story | Verified By |
|---|---|---|---|
| FR-30 | **Header and footer**<br>WHEN any page is shown, the system must show the header and the footer.<br>1. Logo on the left. Signed out: **Sign in** and **Register** on the right. Signed in: the buttons that F0001-US-2 adds (**Profile**, **Sign out**).<br>2. The footer is on every page.<br>_EXAMPLE: `/` for a visitor shows Sign in and Register._ | F0001-US-1 | AC-45 |

#### Serving F0001-US-1 (Sign up) — Errors are clear, never broken pages

| ID | Requirement | User Story | Verified By |
|---|---|---|---|
| FR-31 | **Friendly error pages**<br>IF the backend is down or the URL is unknown, THEN the system must show a clear page, never a crash.<br>1. A failed API call shows "Something went wrong on our side…".<br>2. `/service-unavailable` explains the problem and has a **Try again** button.<br>3. An unknown URL shows the not-found page with a link home.<br>_EXAMPLE: `/nope` → the not-found page._ | F0001-US-1 | AC-46, AC-47 |

#### Serving F0001-US-1 (Sign up) — A visitor can sign up

| ID | Requirement | User Story | Verified By |
|---|---|---|---|
| FR-32 | **Sign-up form**<br>WHEN a visitor submits `/signup`, the system must check the form, send it, and show the code dialog on 201.<br>1. Email, password and confirmation; username and an optional bio. A password mismatch is shown under the confirmation and nothing is sent.<br>2. The button is disabled while waiting.<br>3. `ACCOUNT_EXISTS` → the message plus "Sign in instead" linking to `/signin?email=…`. `USERNAME_TAKEN` → under the username field. 429 → "Try again in N minutes" from `retryAfter`. Field errors under their fields.<br>4. Blocked cookies are detected and explained before submitting.<br>_EXAMPLE: An existing email → "Sign in instead" opens sign-in with the email filled in._ | F0001-US-1 | AC-48, AC-49 |

#### Serving F0001-US-1 (Sign up) — A visitor can verify their email with a code

_Also served by FR-32 (Sign-up form), listed under "A visitor can sign up"._

| ID | Requirement | User Story | Verified By |
|---|---|---|---|
| FR-33 | **Code dialog**<br>WHEN the code dialog is open, the system must let the visitor verify or go back.<br>1. A wrong code → "Wrong code. N attempts left."; the input is cleared and focused.<br>2. The right code → `/signin?verified=1`.<br>3. `USERNAME_TAKEN` or `INVALID_OR_EXPIRED_CODE` → the message, and the dialog closes so the visitor can sign up again.<br>4. "Wrong email? Go back" closes the dialog and focuses the email field. Esc first asks "Leave verification?"<br>_EXAMPLE: The 5th wrong code closes the dialog with "Too many wrong codes. Please sign up again."_ | F0001-US-1 | AC-49, AC-50 |
| FR-34 | **Continue after refresh**<br>WHEN `/signup` loads while a sign-up is pending in this tab, the system must offer to continue it.<br>1. Only the pending email is kept, in `sessionStorage`.<br>2. "Continue verifying alice@…" reopens the dialog.<br>_EXAMPLE: Refreshing during verification doesn't lose the sign-up._ | F0001-US-1 | AC-51 |

#### Serving F0001-US-2 (Sign in & out) — A visitor can sign in

| ID | Requirement | User Story | Verified By |
|---|---|---|---|
| FR-35 | **Sign-in page**<br>WHEN `/signin` is used, the system must sign the visitor in and send them on.<br>1. Any failure shows "Invalid email or password." and clears the password field.<br>2. Success updates the session state, so **Sign in** and **Register** leave the header, then goes to `redirect`.<br>3. `?verified=1` shows "Email verified — please sign in". `?email=` pre-fills the email.<br>_EXAMPLE: `/signin?verified=1` shows the banner above the form._ | F0001-US-2 | AC-52 |

#### Serving F0001-US-2 (Sign in & out) — Pages are only open to the right people

| ID | Requirement | User Story | Verified By |
|---|---|---|---|
| FR-36 | **Page guards and the Profile button**<br>WHEN a page is requested, the system must check the session first and send the user to the right page.<br>1. `/profile` signed out → `/signin?returnTo=%2Fprofile`, and back to `/profile` after sign-in.<br>2. `/signin`, `/signup` signed in → `/`.<br>3. Backend down → `/service-unavailable` with status 503.<br>4. `/profile` shows the signed-in email. The header shows a **Profile** button that opens it.<br>_EXAMPLE: A visitor opens `/profile` → sign-in → back on `/profile`._ | F0001-US-2 | AC-54, AC-55, AC-56 |

#### Serving F0001-US-2 (Sign in & out) — My session stays safe while I'm signed in

| ID | Requirement | User Story | Verified By |
|---|---|---|---|
| FR-37 | **Expired session on a private page**<br>IF the session has ended while the user is on `/profile`, THEN on the next load the system must send them to `/signin?expired=1&returnTo=…`.<br>1. The sign-in page shows "Your session expired. Please sign in again."<br>2. After sign-in, they are back on the page.<br>_EXAMPLE: Idle for over an hour, the user reloads `/profile` → the sign-in page with the message._ | F0001-US-2 | AC-57 |

#### Serving F0001-US-2 (Sign in & out) — A user can sign out

| ID | Requirement | User Story | Verified By |
|---|---|---|---|
| FR-38 | **Sign-out button**<br>WHEN the user clicks **Sign out** in the header, the system must end the session and leave no private data on screen.<br>1. Success → clear cached user data and replace the page with `/signin?signedOut=1`, which shows "You are signed out.", so Back shows nothing private.<br>2. Failure → "Couldn't sign out, try again", and the user stays signed in.<br>3. Other tabs switch to signed out when they get focus (FR-29).<br>_EXAMPLE: Sign out on `/profile`, press Back → still on sign-in, no profile data._ | F0001-US-2 | AC-58, AC-59 |

#### Serving F0001-US-3 (Profile) — A user can view their profile

| ID | Requirement | User Story | Verified By |
|---|---|---|---|
| FR-39 | **Profile card**<br>WHEN the user opens `/profile`, the system must show their username and bio.<br>1. The bio is shown as plain text, never as HTML.<br>_EXAMPLE: A bio of `<script>alert(1)</script>` shows as text, and no dialog fires._ | F0001-US-3 | AC-60 |

#### Serving F0001-US-3 (Profile) — A user can edit their profile

| ID | Requirement | User Story | Verified By |
|---|---|---|---|
| FR-40 | **Edit form**<br>WHEN the user edits their profile on `/profile`, the system must save only the changed fields and show the result.<br>1. Changes persist across reloads, and the new username shows at once.<br>2. A taken username shows under the field.<br>3. Nothing changed → the save button is disabled.<br>_EXAMPLE: Change only the bio, save, reload → the new bio, the same username._ | F0001-US-3 | AC-61 |

---

## 5. Acceptance Criteria

Each criterion proves one or more functional requirements (§4) with a **Given / When / Then** check. They are
split by layer and grouped by story and part, in story order. **An AC sits under the last story it needs**, so it can be
checked as soon as that story is built; the earlier stories it touches point to it. **Validated By (Layer)** names the
layer and the test from `testplan.md` (for example `F0001-signup.api U5` or `E2E E2`), or "Manual check". "A new test"
is one that `testplan.md` does not have yet. A Given that needs an existing account may create it straight in the test
database.

### 5.1 Backend ACs (API & Data)

#### Serving F0001-US-1 (Sign up) — The site is reliable and safe underneath

| ID | Requirement (FRs) | Given | When | Then | Validated By (Layer) |
|---|---|---|---|---|---|
| AC-1 | FR-1, FR-2 | The API is running | `GET /api/health` is called (a) with the database up, (b) with it stopped | (a) 200 `{ status: 'ok' }`. (b) 503 `SERVICE_UNAVAILABLE` as JSON; the API doesn't crash. | Backend: API test — F0000-foundations.api S0; Manual check |
| AC-2 | FR-3 | A guest browser | It calls `GET /api/auth/session` | 401 `UNAUTHORIZED`. No token, and no cookie is set. `Cache-Control: no-store`. | Backend: API test — F0000-foundations.api S1 |
| AC-5 | FR-6 | The mail server is stopped | An email is queued (by hand, or by a sign-up) | The request that queued it still succeeds. The outbox row retries with a growing `next_attempt_at`. Once the mail server starts, the email is sent. | Manual check; Backend: API test — F0000-foundations.api M2 |
| AC-6 | FR-7 | A queued code email | (a) It is sent. (b) Its code expired before it could be sent. | (a) The row is `sent` and its payload is `{}`. (b) It is not sent, and the row is `failed`. | Backend: API test — F0000-foundations.api M1, M3 |

#### Serving F0001-US-1 (Sign up) — A visitor can sign up

| ID | Requirement (FRs) | Given | When | Then | Validated By (Layer) |
|---|---|---|---|---|---|
| AC-7 | FR-8 | The sign-up form | It is sent with an invalid email, a 7-character password, or a 129-character password | 400 `BAD_REQUEST` with `fields` naming each bad field. Nothing is saved. | Backend: API test — F0001-signup.api U1 |
| AC-8 | FR-8 | A sign-up body | It contains an extra key such as `role: "admin"` | 400. Nothing is saved. | Backend: API test — F0001-signup.api U3 |
| AC-9 | FR-8 | Passwords that break a rule | The password (a) has leading or trailing spaces, (b) equals the email | (a) Accepted, and stored with the spaces (sign-in later works only **with** them, U2). (b) 400 `fields.password` "Your password must not be your email address." | Backend: API test — F0001-signup.api U2, U4 |
| AC-10 | FR-10 | A new email, a valid password and valid profile fields | The visitor signs up | 201 `{ message, next: 'verify-email' }`. The `signup_token` cookie is HttpOnly, `Path=/api/auth`, `Max-Age=1800`. `pending_signups` and `otp_codes` hold only hashes of the password, token and code, and the pending row holds the profile fields. An outbox row `signup_otp` exists. No `users` or `profiles` row exists yet. | Backend: API test — F0001-signup.api U5 |
| AC-11 | FR-11 | An account that already has the email | The visitor signs up with it | 409 `ACCOUNT_EXISTS`. No pending row is created. | Backend: API test — F0001-signup.api U6 |
| AC-12 | FR-9 | A messy input: username `" Alice_01 "`, a bio of only spaces | The visitor signs up | 201. The pending row holds `"alice_01"` and a `null` bio. | Backend: API test — F0001-signup.api U21 |
| AC-13 | FR-9 | Usernames `admin`, `ab`, `has space`, `émile`; a 281-character bio | Each is sent | 400 with a field error. Nothing is saved. | Backend: API test — F0001-signup.api U22 |
| AC-14 | FR-11 | An account whose username is `alice_01` | A visitor signs up with `ALICE_01` | 409 `USERNAME_TAKEN` with `fields.username`. No pending row is created. | Backend: API test — F0001-signup.api U23 |
| AC-15 | FR-10 | A pending sign-up in browser A | (a) Browser B signs up with the same email. (b) Browser A signs up again. | (a) There is still 1 pending row and 1 code for the email. A's code now gets 400 `INVALID_OR_EXPIRED_CODE`; B's code verifies. (b) A's old pending row and code are replaced, not duplicated; only the new code works. | Backend: API test — F0001-signup.api U15, U16 |
| AC-16 | FR-12 | 3 code emails already sent to this email in the last hour | A 4th sign-up is sent for it | 429 `RATE_LIMITED`. | Backend: API test — F0001-signup.api U19 |

#### Serving F0001-US-1 (Sign up) — A visitor can verify their email with a code

| ID | Requirement (FRs) | Given | When | Then | Validated By (Layer) |
|---|---|---|---|---|---|
| AC-17 | FR-13 | A pending sign-up | The visitor types a wrong code 4 times | Each time: 400 `WRONG_CODE` with `attemptsLeft` 4, 3, 2, 1. | Backend: API test — F0001-signup.api U7 |
| AC-18 | FR-13 | 4 wrong codes already | The visitor types a 5th wrong code | 400 `INVALID_OR_EXPIRED_CODE`. The cookie is cleared. The pending row is gone. | Backend: API test — F0001-signup.api U8 |
| AC-19 | FR-13 | The code is older than 10 minutes | The visitor types it | 400 `WRONG_CODE` (it counts as a wrong try). | Backend: API test — F0001-signup.api U9 |
| AC-20 | FR-13 | (a) A pending sign-up older than 30 minutes. (b) A second browser with no `signup_token`. | The code is typed | 400 `INVALID_OR_EXPIRED_CODE` "This sign up has expired. Please start again." | Backend: API test — F0001-signup.api U10, U11 |
| AC-21 | FR-14 | A pending sign-up | The visitor types the right code | 200 `{ message, redirect: '/signin' }`. The cookie is cleared. A `users` row and its `profiles` row exist, with the fields from sign-up. **No `sid`** is set. | Backend: API test — F0001-signup.api U12 |
| AC-22 | FR-10 | A new email | Two browsers sign up with it at the same moment | Both get 201, and there is exactly 1 pending row and 1 code for the email. Never a 500. | Backend: API test — F0001-signup.api U13 |
| AC-23 | FR-14 | One browser | It sends the right code twice at the same moment | One 200, one 400. Exactly 1 account and 1 profile exist. | Backend: API test — F0001-signup.api U14 |
| AC-24 | FR-14 | (a) Two browsers signed up with the same username and different emails. (b) A pending sign-up whose email got an account in the meantime. | (a) Both verify. (b) It sends the right code. | (a) The first gets 200. The second gets 409 `USERNAME_TAKEN` "That username was taken. Please sign up again."; no account is created for it, its pending row is gone, and its cookie is cleared. (b) 409 `ACCOUNT_EXISTS`; no second account is created, and the cookie is cleared. | Backend: API test — F0001-signup.api U24, and a new test for (b) |

#### Serving F0001-US-2 (Sign in & out) — A visitor can sign in

| ID | Requirement (FRs) | Given | When | Then | Validated By (Layer) |
|---|---|---|---|---|---|
| AC-25 | FR-15 | An unknown email; a real email with a wrong password | Each tries to sign in | Both get 401 `INVALID_CREDENTIALS` "Invalid email or password." with **identical bodies**. | Backend: API test — F0002-session.api I1 |
| AC-26 | FR-15 | An unknown email and a real email with a wrong password | Each is tried 5 times | The median response times are within about 2× of each other. | Backend: API test — F0002-session.api I2 |
| AC-27 | FR-16 | Correct credentials | The visitor signs in | 200 `{ user, csrfToken, redirect }`. `sid` is HttpOnly, Secure, SameSite=Lax, Path=/, with **no Max-Age**. `expires_at` is about now + 12 hours. The session ID is never in the body. | Backend: API test — F0002-session.api I6 |
| AC-28 | FR-17 | A `returnTo` of `//evil.com`, `/\evil.com`, `https://evil.com`, `javascript:alert(1)`, `/%2F%2Fevil.com` (`%2F` is an encoded `/`), `/\t/evil.com`; and of `/profile?tab=security` | The visitor signs in | `redirect` is `/` for every unsafe value. `/profile?tab=security` is kept. | Backend: API test — F0002-session.api I8, I9 |
| AC-29 | FR-18 | A user signed in on 10 browsers | They sign in on an 11th | Exactly 10 sessions remain. The oldest is gone. | Backend: API test — F0002-session.api I11 |
| AC-30 | FR-3 | A signed-in user | They call `GET /api/auth/session` | 200 `{ user: { id, email, username }, csrfToken }`, with the username from sign-up. `Cache-Control: no-store`. | Backend: API test — F0002-session.api S8 |

#### Serving F0001-US-2 (Sign in & out) — My session stays safe while I'm signed in

| ID | Requirement (FRs) | Given | When | Then | Validated By (Layer) |
|---|---|---|---|---|---|
| AC-3 | FR-4 | A signed-in browser | It sends a PATCH with no `X-CSRF-Token`, or with another session's token | 403 `FORBIDDEN`. Nothing changes. | Backend: API test — F0002-session.api S2, S3 |
| AC-4 | FR-5 | (a) A guest. (b) A signed-in browser with a valid token. | The request carries `Origin: https://evil.example` | 403 `FORBIDDEN` in both cases. The same guest request from our own origin gets through. | Backend: API test — F0000-foundations.api S4; Backend: API test — F0002-session.api S9 |
| AC-31 | FR-19 | A browser that is already signed in | (a) It signs in again. (b) The old `sid` value is replayed. | (a) The old row is deleted and a new one created. (b) It is treated as anonymous, and the cookie is cleared. | Backend: API test — F0002-session.api I10, I12 |
| AC-32 | FR-20 | A session past its absolute end, or idle too long | It calls `GET /api/auth/session` | 401, as for a guest. The row is deleted. | Backend: API test — F0002-session.api I13, I14 |
| AC-33 | FR-21 | A signed-in user | They make 2 requests within a minute | `last_seen_at` is updated only once. | Backend: API test — F0002-session.api I16 |
| AC-34 | FR-4, FR-19 | A CSRF token from an earlier session | It is used after signing in again | 403 `FORBIDDEN` (the secret is new). The new token works. | Backend: API test — F0002-session.api S5 |

#### Serving F0001-US-2 (Sign in & out) — A user can sign out

| ID | Requirement (FRs) | Given | When | Then | Validated By (Layer) |
|---|---|---|---|---|---|
| AC-35 | FR-22 | A signed-in browser | It signs out | 200 "You are signed out." The row is gone. The cookie is cleared with matching attributes. | Backend: API test — F0002-session.api O1 |
| AC-36 | FR-23 | No session and no CSRF header | Sign out is called | 200 "Already signed out." | Backend: API test — F0002-session.api O4 |
| AC-37 | FR-23 | A valid session | Sign out is called without a CSRF token | 403. The session is untouched. | Backend: API test — F0002-session.api O5 |
| AC-38 | FR-23 | (a) A signed-in browser. (b) No session. | Sign out is sent with a key in the body, such as `scope: "all"`, or as `GET` | 400 `BAD_REQUEST` for the body, in both cases. 404 for `GET` (POST only). | Backend: API test — F0002-session.api O6, O7, and a new test for (b) |
| AC-39 | FR-22, FR-23 | A copy of the `sid` cookie in a second browser; separately, a stopped database | (a) The user signs out. (b) Sign out is called with the database down. | (a) The copy is anonymous. (b) 503, and the cookie is **not** cleared. | Backend: API test — F0002-session.api O8; Manual check |

#### Serving F0001-US-3 (Profile) — A user can view their profile

| ID | Requirement (FRs) | Given | When | Then | Validated By (Layer) |
|---|---|---|---|---|---|
| AC-40 | FR-25 | A user who signed up as `alice_01`, bio "Hello!" | They call `GET /api/profile` | 200 `{ profile: { username: "alice_01", bio: "Hello!", createdAt, updatedAt } }`. | Backend: API test — F0003-profile.api P1 |

#### Serving F0001-US-3 (Profile) — A user can edit their profile

| ID | Requirement (FRs) | Given | When | Then | Validated By (Layer) |
|---|---|---|---|---|---|
| AC-41 | FR-26 | A profile `alice_01`, bio "Hello!" | PATCH is sent with only `{ "bio": "New bio" }` | 200. The bio is "New bio". The username is unchanged, in the reply and in a following `GET /api/profile`. | Backend: API test — F0003-profile.api P2 |
| AC-42 | FR-9, FR-26 | A profile | PATCH is sent with `{}`, an unknown key, `userId`, or an invalid value such as username `admin` | 400. Nothing changes. | Backend: API test — F0003-profile.api P5, P6 |
| AC-43 | FR-26 | Another user owns `bob_01` | This user edits their username to `BOB_01` | 409 `USERNAME_TAKEN` "That username is taken." Nothing changes. | Backend: API test — F0003-profile.api P4 |
| AC-44 | FR-9, FR-26 | A profile | The bio is set to `<script>alert(1)</script>` and the username changed, then the session is read | The bio is stored exactly as text. `GET /api/auth/session` shows the new username. | Backend: API test — F0003-profile.api P8, P9 |

### 5.2 Frontend ACs (UI & User Interactions)

#### Serving F0001-US-1 (Sign up) — I see a clear header and footer

| ID | Requirement (FRs) | Given | When | Then | Validated By (Layer) |
|---|---|---|---|---|---|
| AC-45 | FR-30 | An anonymous visitor | They open `/` | Logo on the left. **Sign in** and **Register** on the right. The footer is visible. | Frontend: E2E test — E1 |

#### Serving F0001-US-1 (Sign up) — Errors are clear, never broken pages

| ID | Requirement (FRs) | Given | When | Then | Validated By (Layer) |
|---|---|---|---|---|---|
| AC-46 | FR-31 | The backend is down | (a) A page calls the API. (b) `/service-unavailable` is opened. | (a) A friendly "Something went wrong on our side…" message, not a crash. (b) The page explains the problem and has a **Try again** button. | Frontend: E2E test — E15; Manual check |
| AC-47 | FR-31 | Anyone | They open an unknown URL | The not-found page, with a link home. | Frontend: E2E test — E18 |

#### Serving F0001-US-1 (Sign up) — A visitor can sign up

| ID | Requirement (FRs) | Given | When | Then | Validated By (Layer) |
|---|---|---|---|---|---|
| AC-48 | FR-32 | The sign-up form | (a) The passwords don't match. (b) `ACCOUNT_EXISTS`. (c) `USERNAME_TAKEN`. (d) 429. (e) Cookies are blocked. (f) It is submitted. | (a) An error under the confirmation, nothing sent. (b) The message plus a "Sign in instead" link to `/signin?email=…`. (c) The message under the username field. (d) "Try again in N minutes" from `retryAfter`. (e) A clear message before submitting. (f) The button is disabled while waiting. | Manual check |

#### Serving F0001-US-1 (Sign up) — A visitor can verify their email with a code

| ID | Requirement (FRs) | Given | When | Then | Validated By (Layer) |
|---|---|---|---|---|---|
| AC-49 | FR-32, FR-33 | A visitor on `/signup` | They submit a valid form with a profile and type the code from Mailpit | The code dialog opens. After the right code they are sent to `/signin?verified=1`. (The banner there is AC-52.) | Frontend: E2E test — E2 |
| AC-50 | FR-33 | The code dialog is open | (a) A wrong code. (b) "Wrong email? Go back". (c) Esc. | (a) "Wrong code. N attempts left.", and the input is cleared and focused. (b) Closes and focuses the email field. (c) Asks "Leave verification?" first. | Frontend: E2E test — E3 |
| AC-51 | FR-34 | The code dialog is open | The page is refreshed | "Continue verifying alice@…" appears, and reopens the dialog. | Frontend: E2E test — E4 |

#### Serving F0001-US-2 (Sign in & out) — A visitor can sign in

| ID | Requirement (FRs) | Given | When | Then | Validated By (Layer) |
|---|---|---|---|---|---|
| AC-52 | FR-35 | `/signin` | (a) The credentials are wrong. (b) They are right. (c) The page opens with `?verified=1`. (d) It opens with `?email=alice@example.com`. | (a) One message, "Invalid email or password.", and the password field is cleared. (b) **Sign in** and **Register** leave the header, and the page goes to `redirect`. (c) The "Email verified — please sign in" banner shows. (d) The email field is pre-filled. | Frontend: E2E test — E5 |
| AC-53 | FR-16 | A signed-in browser | The `sid` cookie is inspected in DevTools | Its expiry is "Session". | Manual check |

#### Serving F0001-US-2 (Sign in & out) — Pages are only open to the right people

| ID | Requirement (FRs) | Given | When | Then | Validated By (Layer) |
|---|---|---|---|---|---|
| AC-54 | FR-36 | An anonymous visitor | They open `/profile` | They land on `/signin?returnTo=%2Fprofile`. After sign-in they are back on `/profile`, which shows their email, and the header shows **Profile**. | Frontend: E2E test — E6 |
| AC-55 | FR-36 | A signed-in user | They open `/signin` or `/signup` | They are sent to `/`. | Frontend: E2E test — E7 |
| AC-56 | FR-36 | The backend is down | `/profile` is opened | The `/service-unavailable` page, with status 503. | Manual check |

#### Serving F0001-US-2 (Sign in & out) — My session stays safe while I'm signed in

| ID | Requirement (FRs) | Given | When | Then | Validated By (Layer) |
|---|---|---|---|---|---|
| AC-57 | FR-37 | A user on `/profile` whose session expired | They reload the page | They land on `/signin?expired=1&returnTo=%2Fprofile` with "Your session expired. Please sign in again." | Frontend: E2E test — E13 |

#### Serving F0001-US-2 (Sign in & out) — A user can sign out

| ID | Requirement (FRs) | Given | When | Then | Validated By (Layer) |
|---|---|---|---|---|---|
| AC-58 | FR-38 | A signed-in user on `/profile` | They click **Sign out** in the header, then press Back | They land on `/signin?signedOut=1`, which shows "You are signed out." Back shows no private data. The header shows **Sign in** and **Register**. If sign-out fails, "Couldn't sign out, try again" shows and they stay signed in. | Frontend: E2E test — E8 |
| AC-59 | FR-29, FR-38 | 2 tabs on `/profile`, signed in | Sign out happens in tab A, then tab B gets focus | Tab B's header shows **Sign in** and **Register** again, and its private data is gone. | Frontend: E2E test — E14 |

#### Serving F0001-US-3 (Profile) — A user can view their profile

| ID | Requirement (FRs) | Given | When | Then | Validated By (Layer) |
|---|---|---|---|---|---|
| AC-60 | FR-39 | A user who signed up with a bio of `<script>alert(1)</script>` | They open `/profile` | Their username and bio show. The bio shows as text, and no dialog fires. | Frontend: E2E test — E9 |

#### Serving F0001-US-3 (Profile) — A user can edit their profile

| ID | Requirement (FRs) | Given | When | Then | Validated By (Layer) |
|---|---|---|---|---|---|
| AC-61 | FR-40 | A user on `/profile` | They change only the bio and save, then reload; then they try a taken username | The new bio persists; the username is unchanged. A taken username shows under the field. | Frontend: E2E test — E10 |

### 5.3 Cross-Cutting ACs (Security, Errors, Quality)

These criteria cover many endpoints or pages at once. Each sits under the story where it can first be checked, and
still applies to everything built after it.

#### Serving F0001-US-1 (Sign up) — Every endpoint

| ID | Requirement (FRs) | Given | When | Then | Validated By (Layer) |
|---|---|---|---|---|---|
| AC-64 | FR-2 | Any endpoint | It gets unknown keys or malformed JSON, a body over 10 kB, or an unknown route | 400 `BAD_REQUEST` / 413 `PAYLOAD_TOO_LARGE` / 404 `NOT_FOUND`, always as JSON. Never a 500. | Backend: API test — F0000-foundations.api S6, S7 |
| AC-65 | FR-2 | Any error | It is returned | The shape is `{ error: { code, message, fields?, attemptsLeft?, retryAfter? } }`, and the frontend reacts to `code`, never to the message. | Backend: API test — every API test |
| AC-66 | FR-2 | The database is stopped | Any endpoint is called | 503 `SERVICE_UNAVAILABLE` as JSON. The API keeps running. | Manual check |

#### Serving F0001-US-2 (Sign in & out) — Limits, cookies and stored secrets

| ID | Requirement (FRs) | Given | When | Then | Validated By (Layer) |
|---|---|---|---|---|---|
| AC-67 | FR-27 | The limits in §6.5 | A limit is exceeded | 429 `RATE_LIMITED` with a `Retry-After` header and `retryAfter` in the body. | Backend: API test — rate-limits L1, L2, L4, and new tests for sign-up and profile edits |
| AC-68 | FR-16, FR-28 | Any cookie the API sets | It is inspected | HttpOnly, Secure (localhost is allowed), SameSite=Lax, and the Path from §6.7. Clearing a cookie uses the same attributes. | Backend: API test — F0002-session.api I6; Backend: API test — F0002-session.api O1 |
| AC-69 | FR-3, FR-28 | Any auth or profile response | It is inspected | `Cache-Control: no-store`. | Backend: API test — F0000-foundations.api S1; Backend: API test — F0002-session.api S8 |
| AC-70 | FR-28 | The database and the logs | They are inspected | Passwords are stored only as argon2id hashes. Session IDs, codes and tokens are stored only as hashes, except the code in the outbox row of an email not sent yet. No log line prints a password, code, token, cookie or body. `sessionStorage` holds only the pending sign-up email. | Backend: API test — F0001-signup.api U5; Manual check |

#### Serving F0001-US-3 (Profile) — Private data and every page

| ID | Requirement (FRs) | Given | When | Then | Validated By (Layer) |
|---|---|---|---|---|---|
| AC-62 | FR-24 | Any route that needs a user (`/api/profile`) | It is called with no valid session | 401 `UNAUTHORIZED`. Nothing is saved. | Backend: API test — F0003-profile.api P10 |
| AC-63 | FR-24 | User A and user B | A tries to read or change B's data by any body, URL or header value | Impossible. The user ID always comes from the session, never from the request. | Backend: API test — F0003-profile.api P6 |
| AC-71 | FR-41 | `/`, `/signin`, `/signup`, `/profile` | An accessibility scan runs; and the forms are used by keyboard only | No serious violations. Labels are tied to inputs, errors use `aria-invalid` and `aria-describedby`, and focus moves to the first error. | Frontend: E2E test — E16 |
| AC-72 | FR-41 | A 375 px wide screen | Every page and dialog is opened | It fits, with no horizontal scroll. | Frontend: E2E test — E17 |

---

## 6. Detailed Summary

### 6.1 Traceability at a glance

Every row belongs to the feature F0001 Auth.

| Story | Backend FRs | Frontend FRs | Backend ACs | Frontend ACs | Cross-cutting ACs | Endpoints | Page |
|---|---|---|---|---|---|---|---|
| F0001-US-1 Sign up | FR-1 to FR-3, FR-5 to FR-14, FR-27, FR-28 | FR-29 to FR-34, FR-41 | AC-1, AC-2, AC-5 to AC-24 | AC-45 to AC-51 | AC-64 to AC-66 | `GET /api/health`, `GET /api/auth/session`, `POST /api/auth/signup`, `/verify-email` | layout, `/`, not-found, `/service-unavailable`, `/signup` |
| F0001-US-2 Sign in & out | FR-4, FR-15 to FR-23 | FR-35 to FR-38 | AC-3, AC-4, AC-25 to AC-39 | AC-52 to AC-59 | AC-67 to AC-70 | `POST /api/auth/signin`, `/signout` | `/signin`, header buttons, `/profile` (shell) |
| F0001-US-3 Profile | FR-24 to FR-26 | FR-39, FR-40 | AC-40 to AC-44 | AC-60, AC-61 | AC-62, AC-63, AC-71, AC-72 | `GET` / `PATCH /api/profile` | `/profile` card |

### 6.2 Endpoints

| Method + path | Auth | CSRF | Body | Success |
|---|---|---|---|---|
| `GET /api/health` | — | — | — | 200 `{ status: 'ok' }` |
| `GET /api/auth/session` | ✓ | — | — | 200 `{ user, csrfToken }`. A guest → 401 |
| `POST /api/auth/signup` | — | Origin only | `{ email, password, username, bio? }` | 201 + `signup_token` |
| `POST /api/auth/verify-email` | — | Origin only | `{ code }` | 200 `{ message, redirect: '/signin' }` |
| `POST /api/auth/signin` | — | Origin only | `{ email, password, returnTo? }` | 200 `{ user, csrfToken, redirect }` + `sid` |
| `POST /api/auth/signout` | — | ✓ (only if signed in) | `{}` (no options) | 200 `{ message }` |
| `GET /api/profile` | ✓ | — | — | 200 `{ profile }` |
| `PATCH /api/profile` | ✓ | ✓ | at least 1 of `username`, `bio` | 200 `{ profile }` |

Every request body is strict: an unknown key gives 400. There is deliberately **no** `GET` sign-out.
In the CSRF column, ✓ means the token is needed (with a session) and every POST or PATCH also gets the Origin check;
"Origin only" means a guest calls it, so only the Origin check applies (FR-5).

### 6.3 Pages

| URL | Who can open it | What it shows |
|---|---|---|
| `/` | everyone | Home. Header: logo; Sign in + Register, or Profile + Sign out. Footer. |
| `/signup` | anonymous only | Sign-up form with the profile fields → code dialog |
| `/signin` | anonymous only | Sign-in form, banners |
| `/profile` | signed in only | The signed-in email, the profile, and its edit form |
| `/service-unavailable` | everyone | Backend down, with a "Try again" button |
| anything else | everyone | Not found |

Anonymous-only pages send a signed-in user to `/`. Signed-in-only pages send a visitor to
`/signin?returnTo=…`.

### 6.4 Fixed numbers

| Rule | Value |
|---|---|
| Password length | 8–128 characters, never trimmed |
| Email | trimmed, lowercased, at most 254 characters |
| Session life | 12 h; the cookie ends when the browser closes |
| Session idle limit | 1 h |
| "Last seen" update | at most once a minute |
| Sessions per user | 10; the oldest is deleted |
| Pending sign-up life | 30 min |
| Code life | 10 min, 6 digits, single use |
| Wrong codes allowed | 5, then start again |
| Sign-up code emails | at most 3 per hour per email |
| Username | 3–30 characters, `a-z 0-9 _`, unique, not reserved (`admin`, `root`, `support`, `api`, `me`, `profile`, `signin`, `signup`, `settings`, `help`, `null`, `undefined`) |
| Bio | at most 280 characters; empty → `null` |
| Request body | at most 10 kB |
| Email retries | 30 s, 1 min, 2 min, 4 min; at most 5 tries; a stuck email is retried after 5 min |
| Cleanup | every 10 min; sent emails are kept 7 days |

### 6.5 Rate limits

All limits are multiplied by `RATE_LIMIT_MULTIPLIER` (1 normally; 100 in tests).

| Action | Window | Limit | Counted per |
|---|---|---|---|
| Sign up | 1 h | 10 | IP |
| Sign-up code emails | 1 h | 3 | email |
| Verify email | 15 min | 30 / 10 | IP / sign-up cookie |
| Sign in | 15 min | 20 / 10 | IP / IP + email |
| Profile edits | 15 min | 30 | user |

### 6.6 Error codes and user-facing messages

| Code | Status | Message (exact) |
|---|---|---|
| `BAD_REQUEST` | 400 | "Please fix the highlighted fields." + `fields` (no `fields` when the body is not valid JSON) |
| `WRONG_CODE` | 400 | "That code is not right." + `attemptsLeft` |
| `INVALID_OR_EXPIRED_CODE` | 400 | "This sign up has expired. Please start again." / "Too many wrong codes. Please sign up again." |
| `INVALID_CREDENTIALS` | 401 | "Invalid email or password." |
| `UNAUTHORIZED` | 401 | "Please sign in to continue." |
| `FORBIDDEN` | 403 | "Your request could not be verified. Refresh the page and try again." |
| `NOT_FOUND` | 404 | "Route not found." |
| `ACCOUNT_EXISTS` | 409 | "An account with this email already exists. Please sign in." |
| `USERNAME_TAKEN` | 409 | "That username is taken." / at verify: "That username was taken. Please sign up again." |
| `PAYLOAD_TOO_LARGE` | 413 | "The request is too large." |
| `RATE_LIMITED` | 429 | "Too many attempts. Please wait and try again." + `retryAfter` |
| `INTERNAL_ERROR` | 500 | "Something went wrong. Please try again." |
| `SERVICE_UNAVAILABLE` | 503 | "Something went wrong on our side. Try again in a minute." |

Field messages: "Enter a valid email address." · "That email address is too long." · "Use at least 8 characters." ·
"Use at most 128 characters." · "Enter your password." · "Enter the 6-digit code." ·
"Your password must not be your email address." · "Choose a username." ·
"Use 3–30 letters, numbers or underscores." · "That username is not available." · "Use at most 280 characters."

Success messages: "We sent a 6-digit code to your email." · "Email verified. Please sign in." · "You are
signed out." · "Already signed out."

### 6.7 Cookies

All cookies are HttpOnly, Secure and SameSite=Lax.

| Cookie | Path | Life | Holds |
|---|---|---|---|
| `sid` | `/` | Browser session | Random session ID (stored hashed) |
| `signup_token` | `/api/auth` | 30 min | Link to this browser's pending sign-up |

### 6.8 Data (6 tables)

| Table | Purpose | Key fields | Notes |
|---|---|---|---|
| `users` | 1 row per **verified** account | `email` (unique, lowercase), `password_hash` | If a user row is deleted, their sessions and profile go with it |
| `sessions` | 1 row per signed-in browser | `session_id_hash`, `user_id`, `csrf_secret`, `expires_at`, `last_seen_at`, `ip`, `user_agent` | |
| `pending_signups` | Sign-ups not yet verified | `signup_token_hash`, `email` (unique: one per email), `password_hash`, `username` (not unique), `bio`, `attempts`, `expires_at` | The profile fields wait here until the code is right |
| `otp_codes` | Sign-up codes | `pending_signup_id`, `code_hash`, `expires_at` | One per pending sign-up (`pending_signup_id` is unique) |
| `profiles` | 1 public profile per user, made at verify | `user_id` (primary key), `username` (unique, pattern check), `bio` | |
| `email_outbox` | Emails waiting to be sent | `to_email`, `template`, `payload`, `status`, `attempts`, `next_attempt_at`, `locked_at`, `last_error`, `sent_at` | No link to `users` |

**Changes from the board's database diagram:**

- `users.role` was removed (there is no admin).
- Added: `sessions.user_agent`, and the profile fields on `pending_signups`.
- New tables: `profiles`, `email_outbox`.

### 6.9 Emails

| Template | Sent when | Subject |
|---|---|---|
| `signup_otp` | Sign up | "Your AuthProject code: {code}" |

### 6.10 Current state of the project (2026-12-30)

| Part | State |
|---|---|
| Repo | A Turborepo monorepo: `apps/backend`, `apps/frontend` and the shared `packages/contracts`. Setup is on `main`; each story is built on its own branch and merged by a reviewed pull request. |
| Backend | Built: setup, error handling, the health check, the database schema of this version, the session and CSRF checks, the email outbox with its worker, and every endpoint of F0001-US-1 to F0001-US-3. |
| Frontend | Built on Next.js 16.5: header, footer, home and error pages, `/signup` with the code dialog, `/signin`, the page guard, and `/profile` with its edit form. |
| Stories | F0001-US-1, F0001-US-2 and F0001-US-3 are done on their own branches, and their ACs pass in the automated tests. The by-hand checks by a person, the reviews and the merges into `main` are still open. |
| Tests | Playwright API, E2E, rate-limit and quality suites follow `testplan.md` and pass. The mail-outage test (M2) runs only when asked for. |
| Infra | `docker-compose.yml` runs Postgres (port **5433**) and Mailpit (1025, web 8025). |
| Guides | `tdd.md`, `issues.md`, `backendplan.md`, `frontendplan.md` and `testplan.md` follow this version. |

**Design rule:** no color may be named or used as `base` anywhere in the frontend. Use the semantic tokens
(`brand`, `canvas`, `surface`, `ink`, `muted`, `line`, `danger`, `success`, `warning`).

### 6.11 Keeping this document the source of truth

- Every new behavior needs a story (§2), a workflow step (§3), at least 1 FR (§4)
  and at least 1 AC (§5) before it is built. Each FR names the ACs that verify it, and each story names the FRs
  that serve it.
- When a story's work is finished and its ACs pass, mark it done in the "Stories" row of §6.10.
- When a decision changes behavior, update this file first, then the guides and the code. Bump the version
  and add a line to the change log below.

**Old story IDs.** Version 3.6 grouped ten stories into three, and version 3.7 put those three under one feature.
**Careful:** `F0001-US-2` used to mean "Verify email" (up to v3.5).

| Up to v3.5 | In v3.6 | Now |
|---|---|---|
| F0000-US-1 Header and footer · F0000-US-2 Error pages · F0001-US-1 Sign up · F0001-US-2 Verify email · technical requirements | F0001-US-1 | F0001-US-1 A visitor can sign up |
| F0002-US-1 Sign in · F0002-US-2 Page access · F0002-US-3 Session safety · F0002-US-4 Sign out | F0002-US-1 | F0001-US-2 A user can sign in and out |
| F0003-US-1 View profile · F0003-US-2 Edit profile | F0003-US-1 | F0001-US-3 A user can view and update their profile |

| Version | Date | Change |
|---|---|---|
| 1.0 | 2026-12-21 | First version, from the "Auth 3" board, the three guides and the repository. |
| 1.1 | 2026-12-21 | Made every story and AC checkable in feature order. Stories and ACs were renumbered once. |
| 1.2 | 2026-12-21 | Tables reshaped to the reference FRD format, with a new §4 Functional Requirements. |
| 1.3 | 2026-12-21 | IDs made feature-prefixed (`F0001-FR-1`). |
| 1.4 | 2026-12-21 | Only story IDs keep the feature prefix; FRs and ACs back to `FR-n` and `AC-n`. |
| 1.5 | 2026-12-22 | Sign-up answers `201` instead of `202`. |
| 2.0 | 2026-12-28 | Scope cut to sign up, sign in / sign out and profile. Removed: reset password, change password, delete account, devices, the breach check, and the sign-out `scope` option. IDs renumbered once. |
| 3.0 | 2026-12-28 | After the review of 2.0. **Scope:** resend code, account lockout, the avatar menu and remember me moved to a new "Later phase" list (§1.8); the header gets plain **Profile** and **Sign out** buttons. **Sign-up takes the profile:** display name, username and optional bio are sent with sign-up and the profile is created at verify, so `POST /api/profile`, `PROFILE_EXISTS` and `PROFILE_NOT_FOUND` are gone; F0003 is view (US-1) and edit (US-2). **F0000:** health check, session check, CSRF and the email outbox (old F0000-US-1 to US-4) and the browser session state are now technical requirements with no story; only the header/footer and error pages stay stories (now F0000-US-1, US-2). **Story order:** F0002 is now sign in → page guard → session safety → sign out, and each AC sits under the last story it needs. Fixed: the failed-sign-in AC (old AC-24, now AC-25) no longer needs lockout or a disabled account (that part moved to AC-33); the sign-in page AC (old AC-58, now AC-53) no longer needs the avatar, the expired banner or the signed-out banner (now in AC-58 and AC-59); old AC-60 and AC-61 (avatar) moved to the later phase; the two-tab AC (old AC-63, now AC-60) checks the plain header; the expired-session AC (old AC-66, now AC-58) now comes after the page guard. **New:** AC-42 (edit only the bio → 200, the other fields stay the same), AC-12 to AC-14 and AC-24 (profile fields at sign-up and verify). **Data:** `pending_signups` gains the profile fields; `users` loses the lockout columns; `sessions` loses `remember_me`. All IDs renumbered once. |
| 3.1 | 2026-12-29 | Error codes follow the HTTP status names: `UNAUTHENTICATED` → `UNAUTHORIZED` (401) and `CSRF_FAILED` → `FORBIDDEN` (403). §3.0, FR-4, FR-5, FR-25, AC-3, AC-4, AC-35, AC-63 and §6.6. No other change. |
| 3.2 | 2026-12-29 | **No CSRF token before sign-in.** Guests (sign up, verify email, sign in) are protected by the Origin check alone (FR-5); only signed-in requests need the token (FR-4). `GET /api/auth/session` gives a guest `{ authenticated: false }` with no token, and the `csrf_anon` cookie is gone. Changed: §1.7, §3.0, §3.5, FR-3, FR-4, FR-5, FR-30, AC-2, AC-3, AC-4, AC-35, §6.2, §6.7. |
| 3.3 | 2026-12-29 | **The session endpoint needs sign-in:** `GET /api/auth/session` answers a guest `401 UNAUTHORIZED` (the frontend reads it as "not signed in") and a signed-in user `200 { user, csrfToken }`. **No disabled accounts:** the `is_active` column, the old FR-21 and the old AC-33 are removed (moved to §1.8 Later phase); FR-22 onward and AC-34 onward each move down by one. Changed: §1.4, §1.8, F0002-US-3, §3.0, §3.3, §3.4, FR-3, FR-15, FR-30, AC-2, AC-30, AC-32, §6.2, §6.8. |
| 3.4 | 2026-12-29 | **One 400 code, named after the HTTP status:** `VALIDATION_ERROR` → `BAD_REQUEST`, and malformed JSON now answers 400 `BAD_REQUEST` too (with no `fields`), so `INVALID_JSON` is removed. Changed: FR-2, FR-8, FR-9, FR-23, AC-7, AC-38, AC-64, §6.6. No other change. |
| 3.5 | 2026-12-29 | **Username only:** the display name is removed; the username is the only name (sign-up, profile, `GET /api/auth/session` returns `{ id, email, username }`). **One pending sign-up per email:** `pending_signups.email` is unique, and a newer sign-up for the same email, from any browser, replaces the older one and its code. AC-15 and AC-22 rewritten for this (AC-22 now belongs to FR-10 and F0001-US-1). Changed: §1.1, F0001-US-1, F0002-US-1, F0003-US-1, F0003-US-2, §3.2, §3.6, FR-3, FR-9, FR-10, FR-25, FR-26, FR-32, FR-39, FR-40, AC-12, AC-13, AC-15, AC-22, AC-30, AC-40, AC-41, AC-44, AC-60, AC-61, §6.2, §6.4, §6.6, §6.8. |
| 3.6 | 2026-12-29 | **Three user stories:** the ten stories are grouped into F0001-US-1 (sign up), F0002-US-1 (sign in and out) and F0003-US-1 (profile). Every FR and AC keeps its number and its wording; the technical and cross-cutting requirements still have no story. No behavior changes. |
| 3.7 | 2026-12-30 | **One feature:** F0000 to F0003 become one feature, F0001 Auth, with three stories: F0001-US-1 (sign up), F0001-US-2 (sign in and out) and F0001-US-3 (profile). **Every FR and AC now has a story:** the technical and cross-cutting groups are gone, and their rows moved under the three stories. Every FR and AC keeps its number. **Sign-up check order (§3.2):** "the password equals the email" is checked after "email taken" and "username taken", as in the TDD. **Clearer wording:** the plain code in the outbox (FR-28, AC-10, AC-70), the trimmed bio (FR-9), one code per sign-up as a unique rule (§6.8), sign-out with a key in the body answers 400 even without a session (FR-23, AC-38), `ACCOUNT_EXISTS` at verify is checked (AC-24), 2 profile fields (FR-26), two missing messages (§6.6), and test file names as in `testplan.md`. |
| 3.8 | 2026-12-30 | **Shorter passwords allowed:** a new password needs at least 8 characters instead of 12 (FR-8, AC-7, §2, §3, §6). The maximum stays 128. |
