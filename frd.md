# Feature Requirement Document: AuthProject

**Version 1.1 · Status: Source of truth · Last updated: 2026-12-21**

This document describes what AuthProject must do. When this document and any other file disagree (a guide, a
comment, the code), **this document wins**, and the other file gets fixed.

It was built from:
- the Whimsical board **"Auth 3"** (flows 1–4, the database diagram, the endpoint table and the edge-case boxes);
- `backendplan.md` (built and verified against real containers), `frontendplan.md` and `testplan.md`;
- the current state of the repository (§5.10).

**How to read the IDs.** `AUTH-US-n` is a user story, and `AUTH-AC-n` is an acceptance criterion. `F000n` is a
feature. Every series runs from 1 in the order it appears. A removed ID is retired, never reused. The "§" sign
means "section", so "§5.4" means "go to section 5.4".

**Sections:**
1. Overview
2. User Stories
3. End-to-End Workflow
4. Acceptance Criteria
5. Detailed Summary

---

## 1. Overview

### 1.1 Summary

AuthProject is a complete email-and-password account system. It is a Next.js website on top of an Express
API, with a PostgreSQL database.

A visitor can:
- **sign up** and prove their email with a 6-digit code;
- **sign in**, with an optional "remember me";
- **sign out** of this browser, of their other devices, or of everything;
- **reset a forgotten password** with an emailed code.

A signed-in user can:
- **change their password**;
- create and edit a **profile** (display name, username, bio);
- see and sign out **their devices**;
- **delete their account**.

Every email goes through an **outbox** and a separate worker, so a slow or broken mail server never breaks
a request.

### 1.2 Problem Statement

Most beginner auth systems leak information or break under pressure. They tell attackers which emails have
accounts, they can be brute-forced, they keep sessions alive forever, they accept requests forged by other
websites, and they fail when the mail server is down. AuthProject exists to build an auth system **by hand**
that does none of these things. Each protection is written down here so it can be checked.

### 1.3 Goal

- Give a person a safe, complete account life cycle, from sign up to account deletion.
- Never reveal whether an email has an account (except at sign-up, see §1.4).
- Keep every secret hashed, and every session revocable.
- Keep the product working when a dependency (mail server, breach check) is down.

### 1.4 Non-Goals

- **No admin and no roles.** Only "anonymous" vs "signed in". The `is_active` flag exists and is respected,
  but there is no screen that turns it off.
- **No social sign-in, no two-factor authentication, no magic links.**
- **Sign-up reveals that an account exists.** It answers `409 ACCOUNT_EXISTS`. This was chosen so a real
  user can be sent to "Sign in". Forgot-password does **not** reveal it.
- **No multi-server setup.** Rate-limit counters live in memory and reset when the API restarts.
- **No production deployment.** It runs on localhost.

### 1.5 Actors

| Actor | Role | Involvement |
|---|---|---|
| Visitor | Not signed in | Signs up, verifies email, signs in, resets a password |
| User | Signed in | Changes password, manages profile and devices, signs out, deletes account |
| Attacker | Hostile | Guesses passwords, probes emails, forges requests, replays cookies. Every story must hold against them |
| API (Express) | Internal system | Enforces every rule in this document |
| Email worker | Internal system | Sends the queued emails, retries failures, cleans up expired rows |
| Mail server (Mailpit locally) | External service | Delivers emails |
| Have I Been Pwned | External service | Says whether a new password appears in a known data breach |

### 1.6 Features

| Feature | Name | What it covers | Stories |
|---|---|---|---|
| F0000 | Foundations | Health check, session check, CSRF, email outbox, header and footer, error pages | AUTH-US-1 to AUTH-US-6 |
| F0001 | Sign up | Sign up, verify email, resend code | AUTH-US-7 to AUTH-US-9 |
| F0002 | Sign in / sign out | Sign in, lockout, session life, signed-in header, sign out, protected pages | AUTH-US-10 to AUTH-US-15 |
| F0003 | Forgot / reset password | Request, resend and use a reset code | AUTH-US-16 to AUTH-US-18 |
| F0004 | Change password | Change password while signed in | AUTH-US-19 |
| F0005 | Profile | Create, view and edit a profile | AUTH-US-20 to AUTH-US-21 |
| F0006 | Delete account | Delete the account and everything linked to it | AUTH-US-22 |
| F0007 | My devices | See and sign out signed-in browsers | AUTH-US-23 to AUTH-US-24 |

### 1.7 Key Terms

| Term | Meaning |
|---|---|
| Session | One signed-in browser. A row in `sessions`. The browser holds a random ID in the `sid` cookie, and the database stores only its hash |
| Rotation | Replacing a session with a brand-new one (new ID, new CSRF secret). It happens on sign-in and on change password |
| CSRF token | A value the frontend gets from `GET /api/auth/session` and sends in the `X-CSRF-Token` header with every POST, PATCH or DELETE. Other websites can't read it |
| Pending sign-up | A sign-up whose email code hasn't been typed yet. It is found by the `signup_token` cookie, never by email |
| OTP / code | A 6-digit, single-use code sent by email. It lives 10 minutes |
| Decoy reset | A password-reset row for an email with no account. It behaves exactly like a real one, but no email is sent |
| Lockout | Sign-in refused for a while after 5 wrong passwords in a row |
| Outbox | The `email_outbox` table. Requests queue emails there, and the worker sends them |
| Remember me | Makes the session last 30 days (7 days idle) instead of 12 hours (1 hour idle) |

---

## 2. User Stories

The stories are numbered in one sequence and grouped by feature. They are in **dependency order**: a story can
start only once every story above it is built or in progress. Every acceptance criterion of a story can be
checked as soon as that story and the ones above it are built: nothing waits for a later feature.

**Build rule:** a feature is finished (backend, frontend and its tests) before the next feature starts. The
numbered lines in each description are the user's own conditions. §4 turns them into testable acceptance
criteria.

**Status values:** Not started · In progress · Done.

### F0000 — Foundations

Everything that works before anyone has an account: the API's safety net, the session check, CSRF, the email
outbox, and the website's shell.

| ID | Title | Description | ACs | Status |
|---|---|---|---|---|
| AUTH-US-1 | The API says whether it's working | **As anyone, I want the API to report whether it and its database are up, and to fail with a clear answer instead of crashing, so a problem is never mistaken for a broken site.**<br>1. A health check says whether the API and its database are up.<br>2. With the database down, every request gets a clear "try again" answer, and the API keeps running.<br>3. A malformed or oversized request, or an unknown URL, gets a clear error. | AC-1 | In progress (scaffold `/health` only) |
| AUTH-US-2 | The app knows I'm a visitor | **As a visitor, I want the site to check who I am every time a page loads, so it shows me the right things.**<br>1. Signed out, I'm treated as anonymous but can still send forms.<br>2. The answer is never cached by the browser. | AC-2 | Not started |
| AUTH-US-3 | Other websites can't act as me | **As anyone, I want requests from other websites refused, so a malicious page can't make changes using my cookies.**<br>1. Every change (POST, PATCH, DELETE) needs a secret token only this site can read.<br>2. A request from a foreign origin is refused even if it carries a token. | AC-3, AC-4 | Not started |
| AUTH-US-4 | My emails arrive even if the mail server hiccups | **As anyone, I want my codes and notices delivered reliably, so a mail outage doesn't stop me.**<br>1. My request succeeds even when the mail server is down; the email goes out once it's back.<br>2. Codes aren't kept in the database after the email is sent.<br>3. A code that has already expired is never sent. | AC-5, AC-6 | Not started |
| AUTH-US-5 | I see a clear header and footer | **As a visitor, I want a consistent header and footer, so I always know where I am and where to start.**<br>1. The header shows the logo, **Sign in** and **Register**.<br>2. The footer is on every page. | AC-74 | Not started |
| AUTH-US-6 | Errors are clear, never broken pages | **As anyone, I want a friendly page when something is wrong, so I know whether to wait or go elsewhere.**<br>1. Backend down: a "try again" message or page, not a crash.<br>2. Unknown URL: a "not found" page. | AC-75, AC-76 | Not started |

### F0001 — Sign up

| ID | Title | Description | ACs | Status |
|---|---|---|---|---|
| AUTH-US-7 | A visitor can sign up | **As a visitor, I want to create an account with my email and a password, so I can use the site.**<br>1. My email is cleaned up (spaces trimmed, lowercased).<br>2. My password must be 12–128 characters, must not be my email, and must not be in a known data breach. It is never trimmed.<br>3. If my email already has an account, I'm told to sign in.<br>4. No account exists until I prove my email. | AC-7, AC-8, AC-9, AC-10, AC-11, AC-19, AC-77, AC-78 | Not started |
| AUTH-US-8 | A visitor can verify their email with a code | **As a visitor, I want to type the 6-digit code from my email, so my account is created.**<br>1. A wrong code tells me how many tries I have left. The 5th wrong code makes me start again.<br>2. The code lives 10 minutes, and the whole sign-up 30 minutes.<br>3. I must finish in the browser where I started.<br>4. After verifying, I'm sent to sign in. I'm not signed in automatically.<br>5. If I refresh the page, I can continue verifying. | AC-12, AC-13, AC-14, AC-15, AC-16, AC-17, AC-18, AC-77, AC-79, AC-80 | Not started |
| AUTH-US-9 | A visitor can ask for a new code | **As a visitor, I want to request a new code if mine didn't arrive or expired, so I'm not stuck.**<br>1. I must wait 60 seconds between codes, and the button shows a countdown.<br>2. At most 3 code emails per hour go to one email.<br>3. A new code replaces the old one and gives me my tries back. | AC-20, AC-21, AC-22, AC-23, AC-79 | Not started |

### F0002 — Sign in / sign out

| ID | Title | Description | ACs | Status |
|---|---|---|---|---|
| AUTH-US-10 | A visitor can sign in | **As a visitor, I want to sign in with my email and password, so I reach my account.**<br>1. Any failure shows the same message, "Invalid email or password.", which never says which part was wrong.<br>2. "Remember me" keeps me signed in for 30 days. Without it, closing the browser signs me out.<br>3. After signing in, I return to the page I came from, but only if it's a page on this site.<br>4. At most 10 browsers stay signed in; signing in on an 11th signs out the oldest.<br>5. Once signed in, every page knows my id, email and display name.<br>6. The sign-in page tells me why I'm there (email verified, password updated, session expired, signed out), and keeps an email I already typed elsewhere. | AC-24, AC-25, AC-26, AC-27, AC-28, AC-29, AC-30, AC-81, AC-82 | Not started |
| AUTH-US-11 | My account resists password guessing | **As a user, I want my account to lock briefly after repeated wrong passwords, so nobody can guess it.**<br>1. 5 wrong passwords in a row lock sign-in for 1 minute, then 2, 4, 8… up to 60 minutes.<br>2. The lock message looks exactly like a wrong password.<br>3. A correct sign-in after the lock ends resets the counters. | AC-31, AC-32 | Not started |
| AUTH-US-12 | My session stays safe while I'm signed in | **As a user, I want my session to end by itself when it's old or unused, so a forgotten browser isn't a risk.**<br>1. A session ends after 12 hours (30 days with remember me), or after 1 hour of inactivity (7 days with remember me).<br>2. A copied old session cookie stops working after I sign in again.<br>3. Signing in gives me a new CSRF token, and old tokens stop working.<br>4. A disabled account is signed out everywhere on its next request. | AC-33, AC-34, AC-35, AC-36, AC-37, AC-89 | Not started |
| AUTH-US-13 | The header shows I'm signed in | **As a user, I want my avatar in the header with a small menu, so I can reach my account and sign out from any page.**<br>1. My avatar shows my initials: from my display name, or else my email's first letter.<br>2. It opens a menu with **Profile** and **Sign out**, by mouse or keyboard.<br>3. While the site is still checking, I see a placeholder, never the wrong buttons. | AC-83, AC-84 | Not started |
| AUTH-US-14 | A user can sign out | **As a user, I want to sign out, so nobody can use my account from this browser.**<br>1. Signing out ends the session on the server, so a stolen copy of my cookie dies too.<br>2. Signing out twice is fine.<br>3. If signing out fails, I'm told and stay signed in, so I can retry.<br>4. After signing out, the Back button doesn't show my private data.<br>5. Signing out in one tab updates my other tabs.<br>6. One sign-out request can also end all my other sessions, or every session at once. (The devices list uses this, AUTH-US-24.) | AC-38, AC-39, AC-40, AC-41, AC-42, AC-43, AC-44, AC-85, AC-86 | Not started |
| AUTH-US-15 | Pages are only open to the right people | **As a user, I want private pages to need sign-in and sign-in pages to skip me when I'm signed in, so I never land on the wrong page.**<br>1. Signed out, opening `/profile` sends me to sign in, and then back to `/profile`.<br>2. Signed in, opening `/signin`, `/signup` or `/forgot-password` sends me home.<br>3. If my session expired, I'm told so on the sign-in page.<br>4. If the backend is down, a private page shows the "try again" page.<br>5. `/profile` shows who I'm signed in as. Later features add their cards to it. | AC-87, AC-88, AC-89, AC-90 | Not started |

### F0003 — Forgot / reset password

| ID | Title | Description | ACs | Status |
|---|---|---|---|---|
| AUTH-US-16 | A visitor can ask to reset a forgotten password | **As a visitor, I want a reset code sent to my email, so I can get back in.**<br>1. The site answers exactly the same whether or not my email has an account.<br>2. Only my newest request works.<br>3. At most 3 reset emails per hour go to one email. | AC-45, AC-52, AC-91 | Not started |
| AUTH-US-17 | A visitor can ask for a new reset code | **As a visitor, I want to resend the reset code, so a lost email doesn't stop me.**<br>1. 60 seconds between codes.<br>2. At most 3 codes per reset request; after that I must start again. | AC-46 | Not started |
| AUTH-US-18 | A visitor can set a new password with the code | **As a visitor, I want to enter the code and a new password, so my account is mine again.**<br>1. A wrong or expired code shows one message that never hints whether the account exists.<br>2. A bad new password doesn't use up a code try.<br>3. Success signs out every device, clears any lock, emails me a notice, and sends me to sign in. | AC-47, AC-48, AC-49, AC-50, AC-51, AC-92 | Not started |

### F0004 — Change password

| ID | Title | Description | ACs | Status |
|---|---|---|---|---|
| AUTH-US-19 | A user can change their password | **As a user, I want to change my password by confirming the current one, so I can keep my account secure.**<br>1. A wrong current password is shown under that field, and I stay signed in.<br>2. 5 wrong current passwords sign me out everywhere.<br>3. The new password must differ from the current one and follow the sign-up rules.<br>4. Success signs out my other devices, keeps me signed in here with a fresh session, and emails me a notice. | AC-53, AC-54, AC-55, AC-56, AC-57, AC-58, AC-93 | Not started |

### F0005 — Profile

| ID | Title | Description | ACs | Status |
|---|---|---|---|---|
| AUTH-US-20 | A user can create a profile | **As a user, I want to create a profile with a display name, username and bio, so I have a public identity.**<br>1. Display name: 1–50 characters, spaces tidied.<br>2. Username: 3–30 characters, `a-z 0-9 _`, lowercased, unique, not reserved.<br>3. Bio: up to 280 characters, optional.<br>4. My avatar initials change to my display name. | AC-59, AC-60, AC-61, AC-62, AC-63, AC-66, AC-94 | Not started |
| AUTH-US-21 | A user can view and edit their profile | **As a user, I want to see and change my profile, so it stays up to date.**<br>1. I can change one field or several, but not zero.<br>2. Whatever I type in my bio is shown as plain text. | AC-59, AC-62, AC-64, AC-65, AC-66, AC-94 | Not started |

### F0006 — Delete account

| ID | Title | Description | ACs | Status |
|---|---|---|---|---|
| AUTH-US-22 | A user can delete their account | **As a user, I want to permanently delete my account, so my data is gone.**<br>1. I must type my password and the word `DELETE`.<br>2. Everything linked to me is removed: sessions, profile, resets.<br>3. I get a goodbye email, and I can sign up again with the same email later. | AC-67, AC-68, AC-69, AC-95 | Not started |

### F0007 — My devices

| ID | Title | Description | ACs | Status |
|---|---|---|---|---|
| AUTH-US-23 | A user can see where they're signed in | **As a user, I want a list of my signed-in browsers, so I can spot one I don't recognise.**<br>1. Each shows browser, IP address, and when it was last active.<br>2. The browser I'm using is marked **This device**. | AC-70, AC-96 | Not started |
| AUTH-US-24 | A user can sign out devices from the list | **As a user, I want to sign out any device from my list, so I can cut off a lost laptop.**<br>1. Each row has its own **Sign out**, and I can only sign out my own devices.<br>2. Signing out the device I'm using signs me out.<br>3. One button signs out all my other devices at once. It uses sign-out's "others" option from AUTH-US-14; this story adds only the button. | AC-71, AC-72, AC-73, AC-97 | Not started |

**Note on cross-cutting criteria.** AC-98 to AC-108 (§4.3) apply to **every** story above, so they are not
repeated in each row.

---

## 3. End-to-End Workflow

This section follows each journey step by step, in feature order (§3.0 applies to every feature).

### 3.0 Every request (all features)

1. **The browser talks only to the frontend** (`localhost:3000`). Next.js forwards every `/api/...` request
   to the API (`localhost:4000`).
2. **The API passes every request through the same chain:** security headers → JSON body (max 10 kB) →
   cookies → **session check** → **CSRF check** → rate limit → field validation → the feature's logic → reply.
   Any error, from any step, leaves as `{ error: { code, message, fields?, ... } }`.
3. **The session check** reads the `sid` cookie, hashes it and looks it up. It ends the session if:
   - the ID is unknown;
   - the absolute or idle time has passed;
   - the account is disabled (this deletes all its sessions).

   If the session is still good, it updates "last seen" (at most once a minute). It never refuses a
   request by itself. Routes that need a user refuse anonymous requests with `401 UNAUTHENTICATED`.
4. **The CSRF check** runs on every POST, PATCH and DELETE:
   - It refuses a foreign `Origin` header straight away.
   - It requires an `X-CSRF-Token` header that matches the session's secret (or, for a visitor, the
     `csrf_anon` cookie's secret).
   - A failure answers `403 CSRF_FAILED`.
5. **On every page load the frontend calls `GET /api/auth/session`**, learns who is signed in, and stores
   the CSRF token for its next change.
6. **The frontend's `proxy.ts` guards pages** (from F0002): it keeps visitors off `/profile` and keeps users
   off the sign-in pages. The **API's `requireAuth`** is the real lock.

### 3.1 Emails are delivered (F0000)

1. **A request never sends email itself.** It adds an `email_outbox` row in the same transaction as its other
   writes, so the data and the email either both exist or neither does.
2. **The worker** (`npm run worker -w backend`) takes up to 10 due emails every 2 seconds and sends them:
   - **Sent** → the row is marked `sent`, and its payload (which held the code) is wiped to `{}`.
   - **Failed** → it retries after 30 s, 1 min, 2 min, then 4 min. After 5 attempts the row is marked
     `failed`.
   - **An email taken by a worker that crashed** → it is retried after 5 minutes.
   - **A code email whose code expired before sending** → it is not sent, and is marked `failed`.
3. **Every 10 minutes**, the worker deletes expired sessions, sign-ups, codes and resets, and sent emails
   older than 7 days.

### 3.2 A visitor signs up (F0001)

1. **The visitor opens `/signup`** and types an email, a password and a password confirmation. The
   confirmation is checked in the browser only and never sent.
2. **The API checks the input:**
   - email format, and password length (12–128);
   - no unknown keys (a sent `role` is refused);
   - the password must not equal the email;
   - the password must not appear in a data breach. If the breach service is down, this check is skipped.
3. **If the email already has an account**, the API answers `409 ACCOUNT_EXISTS` and saves nothing. The
   page offers "Sign in instead".
4. **If this email already got 3 code emails this hour**, the API answers `429`.
5. **The API hashes the password**, then, in **1 transaction**:
   - deletes this browser's previous pending sign-up;
   - saves a new pending sign-up (30 minutes);
   - saves a hashed 6-digit code (10 minutes);
   - queues a `signup_otp` email.
6. **The API answers `202`** and sets the `signup_token` cookie.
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
   - **Right code** → the `users` row is created with the stored password hash, the pending row is deleted,
     the cookie is cleared, and the answer is `200 { redirect: '/signin' }`.
   - **Someone verified the same email first in another browser** → the database's unique email rule
     refuses it, and the answer is `409 ACCOUNT_EXISTS`.
10. **The page sends the visitor to `/signin?verified=1`**, with the banner "Email verified — please sign in".
    The visitor is **not** signed in automatically.

**Resending the code** (AUTH-US-9):
1. "Resend" is disabled for 60 seconds, with a countdown.
2. A click calls `POST /api/auth/resend-otp`. The API checks three things:
   - there must still be a pending sign-up for this cookie (otherwise `400`, and the cookie is cleared);
   - 60 seconds must have passed (otherwise `429 RESEND_TOO_SOON` with `retryAfter`);
   - this email must have had fewer than 3 code emails this hour (otherwise `429 RATE_LIMITED`).
3. It then saves a new code (only the newest counts), resets the attempts to 0, and queues the email.

### 3.3 A visitor signs in (F0002)

1. **The visitor opens `/signin`.** If they were sent here, the page carries `?returnTo=`,
   `?verified=1`, `?reset=1`, `?expired=1` or `?signedOut=1`. They type their email and password, and may
   tick **Remember me**.
2. **The API looks for the account.** If a lock has expired, the counters are reset first.
3. **Any failure gives the same `401 INVALID_CREDENTIALS`**, "Invalid email or password.", in about the
   same time. This covers:
   - no such email (a dummy password check still runs, to match the timing);
   - a wrong password (adds 1 to the failure count; the 5th locks the account for 1 × 2^(previous locks)
     minutes, at most 60);
   - a locked account;
   - a disabled account (checked **after** the password).
4. **If the password is right, the session is rotated:**
   - the failure counters reset;
   - this browser's old session is deleted;
   - a new session is created with a new random ID and a new CSRF secret;
   - if the user now has more than 10 sessions, the oldest are deleted.
5. **The API answers `200 { user, csrfToken, redirect }`** and sets `sid`. The cookie gets a `Max-Age` only
   with remember me. `redirect` is `returnTo` only if it is a safe path on this site; otherwise it is `/`.
6. **The frontend stores the new CSRF token** and updates the cached session. It tells other tabs
   "signed-in", then goes to `redirect`. The avatar appears.

### 3.4 A session lives and ends (F0002)

1. **Every request touches "last seen"**, at most once a minute.
2. **A session ends** at its absolute end (12 h or 30 days) or after it has been idle (1 h or 7 days).
   It also ends when the account is disabled, when the user signs out, when a password change or reset
   happens, or when the account is deleted.
3. **A request with an ended session is treated as anonymous**, and the `sid` cookie is cleared. On
   `/profile`, the frontend sends the user to `/signin?expired=1&returnTo=/profile`.

### 3.5 A user signs out (F0002)

1. **The user picks "Sign out"** from the avatar menu. The frontend sends `POST /api/auth/signout`
   `{ scope: 'this' }`. The scope can also be `'others'` (the devices list uses it, §3.10) or `'all'`.
2. **If the browser isn't signed in**, the API answers `200` "Already signed out." No CSRF token is needed.
3. **The API deletes the session rows first.**
   - If the database is down → `503`, and the cookie is **kept** so the user can retry. The page shows
     "Couldn't sign out, try again".
   - `others` → every other session is deleted and this cookie is kept: `200 { revokedCount }`.
   - `this` or `all` → the rows are deleted and the cookie is cleared.
4. **The frontend clears all cached user data** and fetches a new anonymous CSRF token. It tells other tabs
   "signed-out" and goes to `/signin?signedOut=1`. The Back button can't show private data, because every
   private response is `no-store` and the proxy redirects.

### 3.6 A visitor resets a forgotten password (F0003)

1. **The visitor clicks "Forgot password?"** on `/signin`. The typed email is carried over to pre-fill the
   form. They submit their email.
2. **The API always answers `202`** "If an account exists for that email, we sent a 6-digit code." and sets
   the `reset_token` cookie.
   - **Real, active account** → a reset row is saved, replacing this browser's previous reset and the user's
     reset from any other browser, and a `password_reset_otp` email is queued.
   - **No account, or a disabled one** → a **decoy** row is saved (no user, a random code nobody receives).
     It behaves exactly the same from then on.
3. **The page moves to the code step:** code, new password, confirmation, and a Resend button with the same
   60-second countdown. Resend is limited to 3 codes per reset.
4. **The visitor submits the code and the new password:**
   - **A bad new password** → field errors. The code attempt is **not** used.
   - **A wrong, expired or used code, an expired reset, or a decoy** → always the same
     `400 INVALID_OR_EXPIRED_CODE`, "The code is wrong or has expired.", never with `attemptsLeft`. The 5th
     wrong code deletes the reset.
   - **The right code** → in 1 transaction:
     - the password is saved;
     - **every** session of the user is deleted;
     - the lockout is cleared;
     - the reset row is deleted;
     - a `password_changed` email is queued.

     The answer is `200 { redirect: '/signin' }`. Nobody is signed in.
5. **The page sends the visitor to `/signin?reset=1`**, with the banner "Password updated — please sign in".

### 3.7 A user changes their password (F0004)

1. **On `/profile`, the "Change password" card** asks for the current password, a new one, and a
   confirmation.
2. **The API checks the current password:**
   - wrong → `401 WRONG_PASSWORD`, which counts toward the lockout. The user **stays signed in**, and the
     message shows under "Current password".
   - the 5th wrong one → **every session is deleted**, and the answer is `401 UNAUTHENTICATED`, "Too many
     wrong attempts. You've been signed out."
3. **The API checks the new password:** it must differ from the current one (`SAME_PASSWORD`), follow the
   length rules, not equal the email, and not be breached.
4. **Then, in 1 transaction:**
   - every session is deleted;
   - the new password is saved;
   - the lockout is reset;
   - a `password_changed` email is queued;
   - a **new** session is created for this browser, keeping its remember-me setting and end time.

   If another tab already changed the password, the answer is `401`.
5. **The API answers `200 { message, csrfToken, redirect }`** with a new `sid`. The frontend stores the new
   token, shows "Password changed. Other devices were signed out.", and refreshes the device list.

### 3.8 A user manages their profile (F0005)

1. **`/profile` loads the profile** (`GET /api/profile`). If there is none (`{ profile: null }`), it shows
   "Create your profile".
2. **Create** (`POST`) sends a display name, a username and an optional bio. The values are cleaned up:
   - the display name is trimmed and its spaces squashed;
   - the username is lowercased;
   - an empty bio is stored as nothing.

   Errors: a second profile → `409 PROFILE_EXISTS`; a taken username, in any letter case →
   `409 USERNAME_TAKEN` under the field; a reserved or badly formed username → `400`.
3. **Edit** (`PATCH`) sends only the fields that changed, at least 1. With no profile yet → `404`.
4. **After a save**, the page refreshes the session so the avatar initials use the new display name. The bio
   is always shown as plain text.

### 3.9 A user deletes their account (F0006)

1. **In the "Danger zone" card**, the user types their password and the word `DELETE`. The button stays
   disabled until the word matches exactly.
2. **The API checks the password the same way as change password** (§3.7, step 2).
3. **In 1 transaction**, the user row is deleted, which also deletes their sessions, profile and resets, and
   an `account_deleted` email is queued. That email survives, because the outbox isn't linked to the user.
4. **The API answers `200 { redirect: '/' }`.** The frontend clears everything and goes home with the toast
   "Your account has been deleted." The same email can sign up again.

### 3.10 A user manages their devices (F0007)

1. **The "Your devices" card lists every session** (`GET /api/account/sessions`). Each row reads like
   "Chrome on Linux · 127.0.0.1 · active 3 min ago", and the current one has a **This device** badge.
2. **"Sign out"** on a row → `DELETE /api/account/sessions/:id`. Only the user's own sessions can be deleted.
   Someone else's ID, or a made-up one → `404`. A malformed ID → `400`. If the row is the current device,
   the cookie is cleared, the answer says `signedOutHere: true`, and the frontend signs out.
3. **"Sign out of all other devices"** calls the existing sign out with `scope: 'others'` (§3.5,
   AUTH-US-14) and shows the toast "Signed out of N devices". No new endpoint is needed.

### 3.11 The full journey (used as the final walkthrough)

Sign up → read the code in Mailpit → verify → sign in with remember me → create a profile → change the
password → list devices → sign out the others → sign out → forgot password → reset → sign in with the new
password → delete the account → sign up again with the same email.

---

## 4. Acceptance Criteria

The criteria are grouped like §2: by layer, then by feature. **Validated By** names the test from
`testplan.md` (for example `signup.api U5`), or "Manual" when it is checked by hand. An AC that checks several
stories sits once, under the first feature it belongs to. Every AC can be checked once its feature is built:
none needs a later feature.

### 4.1 Backend ACs (API & Data)

#### F0000 — Foundations

| ID | Story | Given | When | Then | Validated By |
|---|---|---|---|---|---|
| AC-1 | US-1 | The API is running | `GET /api/health` is called (a) with the database up, (b) with it stopped | (a) 200 `{ status: 'ok' }`. (b) 503 `SERVICE_UNAVAILABLE` as JSON; the API doesn't crash. | session.api S0, Manual |
| AC-2 | US-2 | An anonymous browser | It calls `GET /api/auth/session` | 200 `{ authenticated: false, csrfToken }`. A `csrf_anon` cookie is set (HttpOnly). `Cache-Control: no-store`. | session.api S1 |
| AC-3 | US-3 | Any browser | It sends a POST with no `X-CSRF-Token`, or with a token from another browser | 403 `CSRF_FAILED`. Nothing changes. | session.api S2, S3 |
| AC-4 | US-3 | A valid CSRF token | The request carries `Origin: https://evil.example` | 403 `CSRF_FAILED`. | session.api S4 |
| AC-5 | US-4 | The mail server is stopped | An email is queued (by hand, or by a sign-up) | The request that queued it still succeeds. The outbox row retries with a growing `next_attempt_at`. Once the mail server starts, the email is sent. | Manual, outbox.api M2 |
| AC-6 | US-4 | A queued code email | (a) It is sent. (b) Its code expired before it could be sent. | (a) The row is `sent` and its payload is `{}`. (b) It is not sent, and the row is `failed`. | outbox.api M1, M3 |

#### F0001 — Sign up

| ID | Story | Given | When | Then | Validated By |
|---|---|---|---|---|---|
| AC-7 | US-7 | The sign-up form | It is sent with an invalid email, an 11-character password, or a 129-character password | 400 `VALIDATION_ERROR` with `fields` naming each bad field. Nothing is saved. | signup.api U1 |
| AC-8 | US-7 | A sign-up body | It contains an extra key such as `role: "admin"` | 400. Nothing is saved. | signup.api U3 |
| AC-9 | US-7 | Passwords that break a rule | The password (a) has leading or trailing spaces, (b) is breached, (c) equals the email | (a) Accepted, and stored with the spaces (sign-in later works only **with** them, U2). (b) 400 `fields.password` "This password has appeared in a data breach. Choose another." (c) 400 `fields.password` "Your password must not be your email address." | signup.api U2, U4 |
| AC-10 | US-7 | A new email and a valid password | The visitor signs up | 202 `{ message, next: 'verify-email' }`. The `signup_token` cookie is HttpOnly, `Path=/api/auth`, `Max-Age=1800`. The database holds only hashes. An outbox row `signup_otp` exists. No `users` row exists yet. | signup.api U5 |
| AC-11 | US-7 | An email that already has an account | The visitor signs up with it | 409 `ACCOUNT_EXISTS`. No pending row is created. | signup.api U6 |
| AC-12 | US-8 | A pending sign-up | The visitor types a wrong code 4 times | Each time: 400 `WRONG_CODE` with `attemptsLeft` 4, 3, 2, 1. | signup.api U7 |
| AC-13 | US-8 | 4 wrong codes already | The visitor types a 5th wrong code | 400 `INVALID_OR_EXPIRED_CODE`. The cookie is cleared. The pending row is gone. | signup.api U8 |
| AC-14 | US-8 | The newest code is older than 10 minutes | The visitor types it | 400 `WRONG_CODE` (it counts as a wrong try). | signup.api U9 |
| AC-15 | US-8 | (a) A pending sign-up older than 30 minutes. (b) A second browser with no `signup_token`. | The code is typed | 400 `INVALID_OR_EXPIRED_CODE` "This sign up has expired. Please start again." | signup.api U10, U11 |
| AC-16 | US-8 | A pending sign-up | The visitor types the right code | 200 `{ message, redirect: '/signin' }`. The cookie is cleared. A `users` row exists. **No `sid`** is set. | signup.api U12 |
| AC-17 | US-8 | Two browsers signed up with the same email | Both verify | One gets 200; the other gets 409 `ACCOUNT_EXISTS`. | signup.api U13 |
| AC-18 | US-8 | One browser | It sends the right code twice at the same moment | One 200, one 400. Exactly 1 account exists. | signup.api U14 |
| AC-19 | US-7 | A victim's pending sign-up | (a) An attacker signs up with the victim's email in another browser. (b) The victim signs up again in the same browser. | (a) The victim can still verify with their own code. (b) The victim's old pending row is replaced, not duplicated. | signup.api U15, U16 |
| AC-20 | US-9 | A code sent less than 60 seconds ago | The visitor asks to resend | 429 `RESEND_TOO_SOON` with `retryAfter` in seconds. | signup.api U17 |
| AC-21 | US-9 | A code sent more than 60 seconds ago | The visitor asks to resend | 200 "We sent a new code." The old code no longer works and the new one does. The attempts are reset to 0. | signup.api U18 |
| AC-22 | US-9 | 3 code emails already sent to this email in the last hour | A 4th is requested, by sign-up or by resend | 429 `RATE_LIMITED`. | signup.api U19 |
| AC-23 | US-9 | No pending sign-up for this cookie | The visitor asks to resend | 400 `INVALID_OR_EXPIRED_CODE`. The cookie is cleared. | signup.api U20 |

#### F0002 — Sign in / sign out

| ID | Story | Given | When | Then | Validated By |
|---|---|---|---|---|---|
| AC-24 | US-10 | An unknown email, a wrong password, a locked account, a disabled account | Each tries to sign in | All four get 401 `INVALID_CREDENTIALS` "Invalid email or password." with **identical bodies**. | signin.api I1 |
| AC-25 | US-10 | An unknown email and a real email with a wrong password | Each is tried 5 times | The median response times are within about 2× of each other. | signin.api I2 |
| AC-26 | US-10 | Correct credentials, no remember me | The visitor signs in | 200 `{ user, csrfToken, redirect }`. `sid` is HttpOnly, Secure, SameSite=Lax, Path=/, with **no Max-Age**. The session ID is never in the body. | signin.api I6 |
| AC-27 | US-10 | Correct credentials with `rememberMe: true` | The visitor signs in | `sid` has a `Max-Age` of about 30 days. `expires_at` is about now + 30 days. | signin.api I7 |
| AC-28 | US-10 | A `returnTo` of `//evil.com`, `/\evil.com`, `https://evil.com`, `javascript:alert(1)`, `/%2F%2Fevil.com`, `/\t/evil.com`; and of `/profile?tab=security` | The visitor signs in | `redirect` is `/` for every unsafe value. `/profile?tab=security` is kept. | signin.api I8, I9 |
| AC-29 | US-10 | A user signed in on 10 browsers | They sign in on an 11th | Exactly 10 sessions remain. The oldest is gone. | signin.api I11 |
| AC-30 | US-10 | A signed-in user (no profile yet) | They call `GET /api/auth/session` | 200 `{ authenticated: true, user: { id, email, displayName: null }, csrfToken }`. `Cache-Control: no-store`. | session.api S8 |
| AC-31 | US-11 | An active account | It gets 5 wrong passwords, then the right one | The right one is still refused with 401. `locked_until` is set. `lock_count` is 1. | signin.api I3 |
| AC-32 | US-11 | A locked account | (a) The lock expires, then the right password is used. (b) It is locked a second time. | (a) 200, and the counters are reset. (b) The second lock is longer than the first (1, 2, 4… minutes, at most 60). | signin.api I4, I5 |
| AC-33 | US-12 | A browser that is already signed in | (a) It signs in again. (b) The old `sid` value is replayed. | (a) The old row is deleted and a new one created. (b) It is treated as anonymous, and the cookie is cleared. | signin.api I10, I12 |
| AC-34 | US-12 | A session past its absolute end, or idle too long | It calls `GET /api/auth/session` | Anonymous. The row is deleted. | signin.api I13, I14 |
| AC-35 | US-12 | A signed-in user | Their account is disabled, then they make a request | The request is anonymous. **All** of that user's sessions are deleted. | signin.api I15 |
| AC-36 | US-12 | A signed-in user | They make 2 requests within a minute | `last_seen_at` is updated only once. | signin.api I16 |
| AC-37 | US-12 | A CSRF token from before sign-in | It is used after sign-in | 403 `CSRF_FAILED` (the secret is new). | session.api S5 |
| AC-38 | US-14 | A signed-in browser | It signs out with `scope: 'this'` | 200 "You are signed out." The row is gone. The cookie is cleared with matching attributes. | signout.api O1 |
| AC-39 | US-14 | A user signed in on 2 browsers | One signs out with `scope: 'others'` | 200 "Signed out of your other devices." with `revokedCount: 1`. This browser stays signed in. The other is anonymous. | signout.api O2 |
| AC-40 | US-14 | A user signed in on several browsers | One signs out with `scope: 'all'` | Every row of that user is gone. | signout.api O3 |
| AC-41 | US-14 | No session and no CSRF header | Sign out is called | 200 "Already signed out." | signout.api O4 |
| AC-42 | US-14 | A valid session | Sign out is called without a CSRF token | 403. The session is untouched. | signout.api O5 |
| AC-43 | US-14 | — | Sign out is sent with `scope: "everything"`, or as `GET` | 400 `fields.scope` for the bad scope. 404 for `GET` (POST only). | signout.api O6, O7 |
| AC-44 | US-14 | A copy of the `sid` cookie in a second browser; separately, a stopped database | (a) The user signs out. (b) Sign out is called with the database down. | (a) The copy is anonymous. (b) 503, and the cookie is **not** cleared. | signout.api O8, Manual |

#### F0003 — Forgot / reset password

| ID | Story | Given | When | Then | Validated By |
|---|---|---|---|---|---|
| AC-45 | US-16 | A real email, an unknown email, a disabled account | Each requests a reset | All get an identical 202 body and identical `reset_token` attributes. Only the real one gets an email. The others get a decoy row with `user_id` NULL. | password-reset.api R1, R2 |
| AC-46 | US-17 | A reset request (real or decoy) | (a) Resend within 60 s. (b) A 4th code for the same reset. | (a) 429 `RESEND_TOO_SOON` for both real and decoy. (b) 429 `RATE_LIMITED`. | password-reset.api R3 |
| AC-47 | US-18 | A real reset and a decoy reset | A wrong code is sent to each; then 5 wrong codes to one | Identical 400 `INVALID_OR_EXPIRED_CODE` "The code is wrong or has expired.", never with `attemptsLeft`. After 5, the row is deleted. | password-reset.api R4, R5 |
| AC-48 | US-18 | A reset with the right code | The new password is too short, breached, or equal to the email | 400 with a field error. The attempt counter is **unchanged**. | password-reset.api R6, R9 |
| AC-49 | US-18 | A user signed in on 2 browsers, with a reset | The right code and a valid password are sent | 200 `{ message, redirect: '/signin' }`. The password is changed. **All** sessions are gone. The lock counters are reset. A `password_changed` email is queued. **No `sid`** is set. | password-reset.api R7 |
| AC-50 | US-18 | (a) A code already used. (b) An expired code or reset. (c) An account deleted after the request. | The code is sent | 400 `INVALID_OR_EXPIRED_CODE`. | password-reset.api R8, R12, R13 |
| AC-51 | US-18 | A locked-out user | They reset their password | The lock is cleared, and they can sign in with the new password. | password-reset.api R10 |
| AC-52 | US-16 | Two reset requests for one user from 2 browsers | The older browser uses its code | 400. Only the newest request works. | password-reset.api R11 |

#### F0004 — Change password

| ID | Story | Given | When | Then | Validated By |
|---|---|---|---|---|---|
| AC-53 | US-19 | An anonymous browser | It calls `POST /api/account/password` | 401 `UNAUTHENTICATED`. | change-password.api C1 |
| AC-54 | US-19 | A signed-in user | They send a wrong current password | 401 `WRONG_PASSWORD` "Your current password is incorrect." They are **still signed in**. | change-password.api C2 |
| AC-55 | US-19 | A signed-in user | The new password equals the current one | 400 `fields.newPassword` "Choose a password you are not using now." | change-password.api C3 |
| AC-56 | US-19 | A user signed in on 2 browsers, one with remember me | They change the password correctly | 200 with a new `csrfToken` and a new `sid`. The old `sid` is anonymous. The other browser is anonymous. `expires_at` and `remember_me` are kept. A `password_changed` email is queued. | change-password.api C4 |
| AC-57 | US-19 | One session | 2 password changes are sent at the same moment | One gets 200, the other 401. | change-password.api C5 |
| AC-58 | US-19 | A signed-in user | They send 5 wrong current passwords | The 5th gets 401 `UNAUTHENTICATED` "Too many wrong attempts. You've been signed out." Every session is gone. | change-password.api C6 |

#### F0005 — Profile

| ID | Story | Given | When | Then | Validated By |
|---|---|---|---|---|---|
| AC-59 | US-20, US-21 | A user with no profile | They call `GET /api/profile` | 200 `{ profile: null }`. | profile.api P1 |
| AC-60 | US-20 | A messy input: `"  Alice   Smith "`, `"Alice_01"`, a bio of only spaces | They create a profile | 201. Display name `"Alice Smith"`, username `"alice_01"`, bio `null`. | profile.api P2 |
| AC-61 | US-20 | A user who already has a profile | They create another | 409 `PROFILE_EXISTS`. | profile.api P3 |
| AC-62 | US-20, US-21 | Another user owns `alice_01` | This user creates or edits with `ALICE_01` | 409 `USERNAME_TAKEN` "That username is taken." | profile.api P4 |
| AC-63 | US-20 | Usernames `admin`, `ab`, `has space`, `émile`; a display name with invisible characters | They are sent | 400 with a field error. | profile.api P5 |
| AC-64 | US-21 | A profile exists | PATCH is sent with `{}`, an unknown key, or `userId` | 400. Nothing changes. | profile.api P6 |
| AC-65 | US-21 | No profile | PATCH is sent | 404 `PROFILE_NOT_FOUND`. | profile.api P7 |
| AC-66 | US-20, US-21 | A bio of `<script>alert(1)</script>` | It is saved, then the session is read | Stored exactly as text. `GET /api/auth/session` shows the new display name. | profile.api P8, P9 |

#### F0006 — Delete account

| ID | Story | Given | When | Then | Validated By |
|---|---|---|---|---|---|
| AC-67 | US-22 | A signed-in user | They delete with a wrong password | 401 `WRONG_PASSWORD`. `failed_attempts` goes up by 1. The 5th wrong one signs them out everywhere, as in AC-58. | delete-account.api D1 |
| AC-68 | US-22 | A user with a profile, 2 sessions and a reset | They delete with the right password | 200 `{ message, redirect: '/' }`. The user, profile, sessions and resets are gone. An `account_deleted` email is still sent. | delete-account.api D2 |
| AC-69 | US-22 | A deleted account | The same email signs up again | It works. | delete-account.api D3 |

#### F0007 — My devices

| ID | Story | Given | When | Then | Validated By |
|---|---|---|---|---|---|
| AC-70 | US-23 | A user signed in on 2 browsers | They call `GET /api/account/sessions` | 200 `{ sessions: [{ id, ip, userAgent, rememberMe, createdAt, lastSeenAt, current }] }`. Exactly 1 has `current: true`. | devices.api V1 |
| AC-71 | US-24 | 2 sessions | The user deletes the other one | 200 `{ message, signedOutHere: false }`. That browser is anonymous. | devices.api V2 |
| AC-72 | US-24 | Another user's session ID, a random UUID, a non-UUID | Each is deleted | 404 `SESSION_NOT_FOUND` for both UUIDs, identical, revealing nothing. 400 for the non-UUID. | devices.api V3 |
| AC-73 | US-24 | The current session's ID | The user deletes it | 200 `{ signedOutHere: true }`. The `sid` cookie is cleared. | devices.api V4 |

### 4.2 Frontend ACs (UI & User Interactions)

#### F0000 — Foundations

| ID | Story | Given | When | Then | Validated By |
|---|---|---|---|---|---|
| AC-74 | US-5 | An anonymous visitor | They open `/` | Logo on the left. **Sign in** and **Register** on the right. No avatar. The footer is visible. | E2E E1 |
| AC-75 | US-6 | The backend is down | (a) A page calls the API. (b) `/service-unavailable` is opened. | (a) A friendly "Something went wrong on our side…" message, not a crash. (b) The page explains the problem and has a **Try again** button. | E2E E15, Manual |
| AC-76 | US-6 | Anyone | They open an unknown URL | The not-found page, with a link home. | E2E E18 |

#### F0001 — Sign up

| ID | Story | Given | When | Then | Validated By |
|---|---|---|---|---|---|
| AC-77 | US-7, US-8 | A visitor on `/signup` | They submit a valid form and type the code from Mailpit | The code dialog opens. After the right code they are sent to `/signin?verified=1`. (The banner there is AC-81.) | E2E E2 |
| AC-78 | US-7 | The sign-up form | (a) The passwords don't match. (b) 409. (c) 429. (d) Cookies are blocked. (e) It is submitted. | (a) An error under the confirmation, nothing sent. (b) The message plus a "Sign in instead" link to `/signin?email=…`. (c) "Try again in N minutes" from `retryAfter`. (d) A clear message before submitting. (e) The button is disabled while waiting. | Manual |
| AC-79 | US-8, US-9 | The code dialog is open | (a) A wrong code. (b) Resend. (c) "Wrong email? Go back". (d) Esc. | (a) "Wrong code. N attempts left.", and the input is cleared and focused. (b) Disabled with a 60 s countdown, then enabled; success shows "We sent a new code." (c) Closes and focuses the email field. (d) Asks "Leave verification?" first. | E2E E3 |
| AC-80 | US-8 | The code dialog is open | The page is refreshed | "Continue verifying alice@…" appears, and reopens the dialog. | E2E E4 |

#### F0002 — Sign in / sign out

| ID | Story | Given | When | Then | Validated By |
|---|---|---|---|---|---|
| AC-81 | US-10 | `/signin` | (a) The credentials are wrong. (b) They are right. (c) The page opens with `?verified=1`, `?reset=1`, `?expired=1` or `?signedOut=1`. (d) It opens with `?email=alice@example.com`. | (a) One message, "Invalid email or password.", and the password field is cleared. (b) The avatar appears, and the page goes to `redirect`. (c) The matching banner shows. (d) The email field is pre-filled. | E2E E5, Manual |
| AC-82 | US-10 | Sign-in without remember me | The `sid` cookie is inspected in DevTools | Its expiry is "Session". | Manual |
| AC-83 | US-13 | A signed-in user on a slow network | They reload a page | A neutral placeholder circle shows until the session is known. **Sign in** never flashes. | Manual |
| AC-84 | US-13 | A signed-in user | They use the avatar | The initials come from the display name, or from the email's first letter. The menu opens by keyboard, Esc closes it, and focus returns to the avatar. The menu holds **Profile** and **Sign out**. | E2E E5 |
| AC-85 | US-14 | A signed-in user on `/profile` | They sign out, then press Back | They land on `/signin?signedOut=1`. Back shows no private data. The header is anonymous. If sign-out fails, "Couldn't sign out, try again" shows and they stay signed in. | E2E E8 |
| AC-86 | US-14 | 2 tabs, signed in | Sign out happens in tab A, then tab B gets focus | Tab B's header switches to Sign in / Register. | E2E E14 |
| AC-87 | US-15 | An anonymous visitor | They open `/profile` | They land on `/signin?returnTo=%2Fprofile`. After sign-in they are back on `/profile`, which shows their email. | E2E E6 |
| AC-88 | US-15 | A signed-in user | They open `/signin`, `/signup` or `/forgot-password` | They are sent to `/`. | E2E E7 |
| AC-89 | US-12, US-15 | A user on `/profile` whose session expired | They reload the page | They land on `/signin?expired=1&returnTo=%2Fprofile` with "Your session expired. Please sign in again." | E2E E13 |
| AC-90 | US-15 | The backend is down | `/profile` is opened | The `/service-unavailable` page, with status 503. | Manual |

#### F0003 — Forgot / reset password

| ID | Story | Given | When | Then | Validated By |
|---|---|---|---|---|---|
| AC-91 | US-16 | `/forgot-password` | A real email, then an unknown email, is submitted | Both show the same screen: "If an account exists for that email, we sent a 6-digit code." Only the real one gets a Mailpit email. | E2E E11 |
| AC-92 | US-18 | The code step | (a) The right code and a new password. (b) A wrong code. (c) A bad new password. | (a) `/signin?reset=1`, and sign-in works with the new password. (b) "The code is wrong or has expired.", with a **Start again** button that returns to the email step (the page can't tell whether the reset still exists, by design). (c) Field errors. | E2E E11 |

#### F0004 — Change password

| ID | Story | Given | When | Then | Validated By |
|---|---|---|---|---|---|
| AC-93 | US-19 | 2 browsers signed in | The password is changed in one, on the `/profile` "Change password" card | The toast "Password changed. Other devices were signed out." shows. The form is reset. The other browser is sent to sign-in on its next navigation. `WRONG_PASSWORD` shows under "Current password". | E2E E10 |

#### F0005 — Profile

| ID | Story | Given | When | Then | Validated By |
|---|---|---|---|---|---|
| AC-94 | US-20, US-21 | `/profile` with no profile | The user creates, edits, then reloads | The data persists. The initials update. A taken username shows under the field. A `<script>alert(1)</script>` bio shows as text, and no dialog fires. | E2E E9 |

#### F0006 — Delete account

| ID | Story | Given | When | Then | Validated By |
|---|---|---|---|---|---|
| AC-95 | US-22 | The Danger zone card | The user types their password and `DELETE` | The button is enabled only for exactly `DELETE`. Success ends on `/`, signed out, with "Your account has been deleted." A wrong password shows under the field. | E2E E12 |

#### F0007 — My devices

| ID | Story | Given | When | Then | Validated By |
|---|---|---|---|---|---|
| AC-96 | US-23 | 2 sessions | The "Your devices" card is opened | Rows read like "Chrome on Linux · 127.0.0.1 · active 3 min ago". Exactly one has a **This device** badge. | E2E E19 |
| AC-97 | US-24 | 3 sessions | (a) Another row's **Sign out**. (b) "Sign out of all other devices". (c) This device's **Sign out**. (d) A row that is already gone. | (a) The row disappears. (b) "Signed out of N devices", and only this device is left. (c) The user is signed out. (d) A 404 just refreshes the list. | E2E E19 |

### 4.3 Cross-Cutting ACs (Security, Errors, Quality)

These are not grouped by feature: every row applies to every endpoint and every story, from the feature that
first adds the thing it checks.

| ID | Given | When | Then | Validated By |
|---|---|---|---|---|
| AC-98 | Any route that needs a user (`/api/profile`, `/api/account/...`) | It is called with no valid session | 401 `UNAUTHENTICATED`. Nothing is saved. | profile.api P10, change-password.api C1 |
| AC-99 | User A and user B | A tries to read or change B's data by any body, URL or header value | Impossible. The user ID always comes from the session, never from the request. | profile.api P6, devices.api V3 |
| AC-100 | Any endpoint | It gets unknown keys, malformed JSON, a body over 10 kB, or an unknown route | 400 `VALIDATION_ERROR` / 400 `INVALID_JSON` / 413 `PAYLOAD_TOO_LARGE` / 404 `NOT_FOUND`, always as JSON. Never a 500. | session.api S6, S7 |
| AC-101 | Any error | It is returned | The shape is `{ error: { code, message, fields?, attemptsLeft?, retryAfter? } }`, and the frontend reacts to `code`, never to the message. | All API tests |
| AC-102 | The database is stopped | Any endpoint is called | 503 `SERVICE_UNAVAILABLE` as JSON. The API keeps running. | Manual |
| AC-103 | The limits in §5.5 | A limit is exceeded | 429 `RATE_LIMITED` with a `Retry-After` header and `retryAfter` in the body. | rate-limits L1 to L4 |
| AC-104 | Any cookie the API sets | It is inspected | HttpOnly, Secure (localhost is allowed), SameSite=Lax, and the Path from §5.7. Clearing a cookie uses the same attributes. | signin.api I6, signout.api O1 |
| AC-105 | Any auth, account or profile response | It is inspected | `Cache-Control: no-store`. | session.api S1, S8 |
| AC-106 | The database and the logs | They are inspected | Passwords are stored only as argon2id hashes. Session IDs, codes and tokens are stored only as hashes. No log line prints a password, code, token, cookie or body. `sessionStorage` holds only the pending sign-up email. | signup.api U5, Manual |
| AC-107 | `/`, `/signin`, `/signup`, `/profile` | An accessibility scan runs; and the forms are used by keyboard only | No serious violations. Labels are tied to inputs, errors use `aria-invalid` and `aria-describedby`, and focus moves to the first error. | E2E E16 |
| AC-108 | A 375 px wide screen | Every page and dialog is opened | It fits, with no horizontal scroll. | E2E E17 |

---

## 5. Detailed Summary

### 5.1 Traceability at a glance

| Feature | Stories | Backend ACs | Frontend ACs | Endpoints | Page |
|---|---|---|---|---|---|
| F0000 Foundations | US-1 to US-6 | AC-1 to AC-6 | AC-74 to AC-76 | `GET /api/health`, `GET /api/auth/session` | layout, `/`, not-found, `/service-unavailable` |
| F0001 Sign up | US-7 to US-9 | AC-7 to AC-23 | AC-77 to AC-80 | `POST /api/auth/signup`, `/verify-email`, `/resend-otp` | `/signup` |
| F0002 Sign in / out | US-10 to US-15 | AC-24 to AC-44 | AC-81 to AC-90 | `POST /api/auth/signin`, `/signout` | `/signin`, avatar menu, `/profile` (shell) |
| F0003 Reset | US-16 to US-18 | AC-45 to AC-52 | AC-91, AC-92 | `POST /api/auth/forgot-password`, `/forgot-password/resend`, `/reset-password` | `/forgot-password` |
| F0004 Change password | US-19 | AC-53 to AC-58 | AC-93 | `POST /api/account/password` | `/profile` card |
| F0005 Profile | US-20, US-21 | AC-59 to AC-66 | AC-94 | `GET` / `POST` / `PATCH /api/profile` | `/profile` card |
| F0006 Delete account | US-22 | AC-67 to AC-69 | AC-95 | `DELETE /api/account` | `/profile` card |
| F0007 Devices | US-23, US-24 | AC-70 to AC-73 | AC-96, AC-97 | `GET /api/account/sessions`, `DELETE /api/account/sessions/:id` | `/profile` card |
| All | All | AC-98 to AC-108 (cross-cutting) | | | |

### 5.2 Endpoints

| Method + path | Auth | CSRF | Body | Success |
|---|---|---|---|---|
| `GET /api/health` | — | — | — | 200 `{ status: 'ok' }` |
| `GET /api/auth/session` | — | — | — | 200 `{ authenticated, user?, csrfToken }` |
| `POST /api/auth/signup` | — | ✓ | `{ email, password }` | 202 + `signup_token` |
| `POST /api/auth/verify-email` | — | ✓ | `{ code }` | 200 `{ message, redirect: '/signin' }` |
| `POST /api/auth/resend-otp` | — | ✓ | `{}` | 200 `{ message }` |
| `POST /api/auth/signin` | — | ✓ | `{ email, password, rememberMe?, returnTo? }` | 200 `{ user, csrfToken, redirect }` + `sid` |
| `POST /api/auth/signout` | — | ✓ (only if signed in) | `{ scope?: 'this' \| 'others' \| 'all' }` | 200 `{ message, revokedCount? }` |
| `POST /api/auth/forgot-password` | — | ✓ | `{ email }` | always 202 + `reset_token` |
| `POST /api/auth/forgot-password/resend` | — | ✓ | `{}` | 200 |
| `POST /api/auth/reset-password` | — | ✓ | `{ code, newPassword }` | 200 `{ message, redirect: '/signin' }` |
| `POST /api/account/password` | ✓ | ✓ | `{ currentPassword, newPassword }` | 200 `{ message, csrfToken, redirect }` + new `sid` |
| `GET /api/profile` | ✓ | — | — | 200 `{ profile }` (`null` if none) |
| `POST /api/profile` | ✓ | ✓ | `{ displayName, username, bio? }` | 201 `{ profile }` |
| `PATCH /api/profile` | ✓ | ✓ | at least 1 of the 3 fields | 200 `{ profile }` |
| `DELETE /api/account` | ✓ | ✓ | `{ password }` | 200 `{ message, redirect: '/' }` |
| `GET /api/account/sessions` | ✓ | — | — | 200 `{ sessions: [...] }` |
| `DELETE /api/account/sessions/:id` | ✓ | ✓ | — | 200 `{ message, signedOutHere }` |

Every request body is strict: an unknown key gives 400. There is deliberately **no** `GET` sign-out.

### 5.3 Pages

| URL | Who can open it | What it shows |
|---|---|---|
| `/` | everyone | Home. Header: logo; Sign in + Register, or the avatar menu. Footer. |
| `/signup` | anonymous only | Sign-up form → code dialog |
| `/signin` | anonymous only | Sign-in form, remember me, "Forgot password?", banners |
| `/forgot-password` | anonymous only | Email step → code + new password step |
| `/profile` | signed in only | 4 cards: Profile, Change password, Your devices, Danger zone |
| `/service-unavailable` | everyone | Backend down, with a "Try again" button |
| anything else | everyone | Not found |

Anonymous-only pages send a signed-in user to `/`. Signed-in-only pages send a visitor to
`/signin?returnTo=…`.

### 5.4 Fixed numbers

| Rule | Value |
|---|---|
| Password length | 12–128 characters, never trimmed |
| Email | trimmed, lowercased, at most 254 characters |
| Session life | 12 h (30 days with remember me) |
| Session idle limit | 1 h (7 days with remember me) |
| "Last seen" update | at most once a minute |
| Sessions per user | 10; the oldest is deleted |
| Pending sign-up life | 30 min |
| Code life | 10 min, 6 digits, single use, only the newest counts |
| Wrong codes allowed | 5, then start again |
| Resend cooldown | 60 s |
| Sign-up code emails | at most 3 per hour per email |
| Reset request life | 30 min; at most 3 codes per reset |
| Reset emails | at most 3 per hour per email |
| Lockout | 5 wrong passwords → 1 min, then 2, 4, 8… at most 60 min |
| Display name | 1–50 characters, no invisible characters |
| Username | 3–30 characters, `a-z 0-9 _`, unique, not reserved (`admin`, `root`, `support`, `api`, `me`, `profile`, `signin`, `signup`, `settings`, `help`, `null`, `undefined`) |
| Bio | at most 280 characters; empty → `null` |
| Request body | at most 10 kB |
| Email retries | 30 s, 1 min, 2 min, 4 min; at most 5 tries; a stuck email is retried after 5 min |
| Cleanup | every 10 min; sent emails are kept 7 days |
| Breach check | Have I Been Pwned, 2 s timeout. If it is down, the check is skipped |

### 5.5 Rate limits

All limits are multiplied by `RATE_LIMIT_MULTIPLIER` (1 normally; 100 in tests).

| Action | Window | Limit | Counted per |
|---|---|---|---|
| Sign up | 1 h | 10 | IP |
| Sign-up code emails | 1 h | 3 | email |
| Verify email | 15 min | 30 / 10 | IP / sign-up cookie |
| Resend code | 1 h | 10 | IP |
| Sign in | 15 min | 20 / 10 | IP / IP + email |
| Forgot password | 1 h | 5 / 3 | IP / email |
| Resend reset code | 1 h | 10 | IP |
| Reset password | 15 min | 20 / 10 | IP / reset cookie |
| Change password | 15 min | 10 | user |
| Delete account | 15 min | 5 | user |
| Profile writes | 15 min | 30 | user |

### 5.6 Error codes and user-facing messages

| Code | Status | Message (exact) |
|---|---|---|
| `VALIDATION_ERROR` | 400 | "Please fix the highlighted fields." + `fields` |
| `INVALID_JSON` | 400 | "The request body is not valid JSON." |
| `WRONG_CODE` | 400 | "That code is not right." + `attemptsLeft` |
| `INVALID_OR_EXPIRED_CODE` | 400 | Sign-up: "This sign up has expired. Please start again." / "Too many wrong codes. Please sign up again." Reset: "The code is wrong or has expired." |
| `INVALID_CREDENTIALS` | 401 | "Invalid email or password." |
| `UNAUTHENTICATED` | 401 | "Please sign in to continue." / lockout: "Too many wrong attempts. You've been signed out." |
| `WRONG_PASSWORD` | 401 | "Your current password is incorrect." (still signed in) |
| `CSRF_FAILED` | 403 | "Your request could not be verified. Refresh the page and try again." |
| `NOT_FOUND` | 404 | "Route not found." |
| `PROFILE_NOT_FOUND` | 404 | "You have not created a profile yet." |
| `SESSION_NOT_FOUND` | 404 | "That device session was not found." |
| `ACCOUNT_EXISTS` | 409 | "An account with this email already exists. Please sign in." |
| `PROFILE_EXISTS` | 409 | "You already have a profile." |
| `USERNAME_TAKEN` | 409 | "That username is taken." |
| `PAYLOAD_TOO_LARGE` | 413 | "The request is too large." |
| `RATE_LIMITED` | 429 | "Too many attempts. Please wait and try again." + `retryAfter` |
| `RESEND_TOO_SOON` | 429 | "Please wait before asking for another code." + `retryAfter` |
| `INTERNAL_ERROR` | 500 | "Something went wrong. Please try again." |
| `SERVICE_UNAVAILABLE` | 503 | "Something went wrong on our side. Try again in a minute." |

Field messages: "Enter a valid email address." · "Use at least 12 characters." · "Use at most 128 characters." ·
"Enter the 6-digit code." · "This password has appeared in a data breach. Choose another." · "Your password
must not be your email address." · "Choose a password you are not using now." · "That username is not
available."

Success messages: "We sent a 6-digit code to your email." · "We sent a new code." · "Email verified. Please
sign in." · "You are signed out." · "Already signed out." · "Signed out of your other devices." · "If an
account exists for that email, we sent a 6-digit code." · "Password updated. Please sign in." · "Password
changed. Other devices were signed out." · "Your account has been deleted." · "That device has been signed out."

### 5.7 Cookies

All cookies are HttpOnly, Secure and SameSite=Lax.

| Cookie | Path | Life | Holds |
|---|---|---|---|
| `sid` | `/` | Browser session; `Max-Age` 30 days only with remember me | Random session ID (stored hashed) |
| `signup_token` | `/api/auth` | 30 min | Link to this browser's pending sign-up |
| `reset_token` | `/api/auth` | 30 min | Link to this browser's reset |
| `csrf_anon` | `/` | Browser session | CSRF secret for a visitor |

### 5.8 Data (7 tables)

| Table | Purpose | Key fields | Notes |
|---|---|---|---|
| `users` | 1 row per **verified** account | `email` (unique, lowercase), `password_hash`, `is_active`, `failed_attempts`, `lock_count`, `locked_until`, `password_changed_at` | Deleting a user deletes their sessions, profile and resets |
| `sessions` | 1 row per signed-in browser | `session_id_hash`, `user_id`, `csrf_secret`, `remember_me`, `expires_at`, `last_seen_at`, `ip`, `user_agent` | |
| `pending_signups` | Sign-ups not yet verified | `signup_token_hash`, `email` (not unique), `password_hash`, `attempts`, `expires_at` | |
| `otp_codes` | Sign-up codes | `pending_signup_id`, `code_hash`, `expires_at` | Only the newest counts |
| `password_resets` | Reset requests | `reset_token_hash`, `user_id` (NULL = decoy), `email`, `code_hash`, `attempts`, `send_count`, `code_expires_at`, `expires_at`, `last_sent_at` | At most 1 per real user |
| `profiles` | Optional public profile | `user_id` (primary key), `display_name`, `username` (unique, pattern check), `bio` | |
| `email_outbox` | Emails waiting to be sent | `to_email`, `template`, `payload`, `status`, `attempts`, `next_attempt_at`, `locked_at`, `last_error`, `sent_at` | No link to `users`, so the goodbye email survives |

**Changes from the board's database diagram:**
- `users.role` was removed (there is no admin).
- Added: `users.lock_count`, `users.password_changed_at`, `sessions.remember_me`, `sessions.user_agent`.
- New tables: `password_resets`, `profiles`, `email_outbox`.

### 5.9 Emails

| Template | Sent when | Subject |
|---|---|---|
| `signup_otp` | Sign up, resend code | "Your AuthProject code: {code}" |
| `password_reset_otp` | Forgot password, resend (real accounts only) | "Your AuthProject password reset code: {code}" |
| `password_changed` | Password reset or changed | "Your AuthProject password was changed" |
| `account_deleted` | Account deleted | "Your AuthProject account was deleted" |

### 5.10 Current state of the project (2026-12-21)

| Part | State |
|---|---|
| Repo | A monorepo with npm workspaces `Backend` and `FrontEnd`. The scaffolds and this document are committed and pushed to `origin/main`. |
| Backend | Scaffold only: Express 5, `GET /health` (no database check, not yet under `/api`), and an empty Drizzle schema in `src/db/`. The guide moves it to `src/data/` and builds §5.2 in feature order: F0000 → F0001 → F0002 → F0003 → F0004 → F0005 → F0006 → F0007. |
| Frontend | The Next.js 16.5 scaffold page, with React Query, react-hook-form, zod, Tailwind 4 and Playwright installed. The guide moves `src/app` to `app/`. |
| Tests | Not started. Playwright API, E2E and rate-limit suites are planned in `testplan.md`. |
| Infra | Planned `docker-compose.yml` for Postgres (port **5433**) and Mailpit (1025, web 8025). `Backend/.env.example` still says port 5432 and must be updated. |
| Guides | `backendplan.md` is rewritten and verified. `frontendplan.md` and `testplan.md` are being rewritten in the same style, in this document's feature order, so each feature is finished (backend → frontend → tests) before the next one starts. |

**Design rule:** no color may be named or used as `base` anywhere in the frontend. Use the semantic tokens
(`brand`, `canvas`, `surface`, `ink`, `muted`, `line`, `danger`, `success`, `warning`).

### 5.11 Keeping this document the source of truth

- Every new behavior needs a story (§2), a workflow step (§3) and at least 1 AC (§4) before it is built.
- When a story's work is finished and its ACs pass, change its **Status** to Done.
- When a decision changes behavior, update this file first, then the guides and the code. Bump the version
  and add a line to the change log below.

| Version | Date | Change |
|---|---|---|
| 1.0 | 2026-12-21 | First version, from the "Auth 3" board, the three guides and the repository. |
| 1.1 | 2026-12-21 | Made every story and AC checkable in feature order. F0000 now holds only what works without an account (health, session check, CSRF, outbox, header, error pages). The signed-in header, cross-tab sign-out and protected pages moved to F0002 (AUTH-US-13 to AUTH-US-15). "Sign out all others" belongs to AUTH-US-14 only; AUTH-US-24 adds just its button. Signed-in session check split out as AC-30; the sign-in banners and `?email=` pre-fill moved to AC-81. Wording of AC-92 (Start again) and AC-95 (deletion message) matched to the backend. New tests named: S0, S8, V1–V4, E18, E19. **Stories and ACs were renumbered once**, which the "never reuse an ID" rule allows only because no guide, code or test used the 1.0 IDs yet. From 1.1 on, IDs are retired, never reused. |
