# Feature Requirement Document: AuthProject

**Version 1.5 · Status: Source of truth · Last updated: 2026-12-22**

This document describes what AuthProject must do. When this document and any other file disagree (a guide, a
comment, the code), **this document wins**, and the other file gets fixed.

It was built from:

- the Whimsical board **"Auth 3"** (flows 1–4, the database diagram, the endpoint table and the edge-case boxes);
- `backendplan.md` (built and verified against real containers), `frontendplan.md` and `testplan.md`;
- the current state of the repository (§6.10).

**How to read the IDs.** A user story ID starts with its feature, as `F000n-US-n`, and stories are numbered from 1
inside each feature: `F0001-US-1` is the first story of F0001. `FR-n` is a functional requirement and `AC-n` an
acceptance criterion; each of these series runs from 1 across the whole document, in the order it appears. A
removed ID is retired, never reused. The "§" sign
means "section", so "§6.4" means "go to section 6.4".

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

| Actor                         | Role             | Involvement                                                                                            |
| ----------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------ |
| Visitor                       | Not signed in    | Signs up, verifies email, signs in, resets a password                                                  |
| User                          | Signed in        | Changes password, manages profile and devices, signs out, deletes account                              |
| Attacker                      | Hostile          | Guesses passwords, probes emails, forges requests, replays cookies. Every story must hold against them |
| API (Express)                 | Internal system  | Enforces every rule in this document                                                                   |
| Email worker                  | Internal system  | Sends the queued emails, retries failures, cleans up expired rows                                      |
| Mail server (Mailpit locally) | External service | Delivers emails                                                                                        |
| Have I Been Pwned             | External service | Says whether a new password appears in a known data breach                                             |

### 1.6 Features

| Feature | Name                    | What it covers                                                                  | Stories                  |
| ------- | ----------------------- | ------------------------------------------------------------------------------- | ------------------------ |
| F0000   | Foundations             | Health check, session check, CSRF, email outbox, header and footer, error pages | F0000-US-1 to F0000-US-6 |
| F0001   | Sign up                 | Sign up, verify email, resend code                                              | F0001-US-1 to F0001-US-3 |
| F0002   | Sign in / sign out      | Sign in, lockout, session life, signed-in header, sign out, protected pages     | F0002-US-1 to F0002-US-6 |
| F0003   | Forgot / reset password | Request, resend and use a reset code                                            | F0003-US-1 to F0003-US-3 |
| F0004   | Change password         | Change password while signed in                                                 | F0004-US-1               |
| F0005   | Profile                 | Create, view and edit a profile                                                 | F0005-US-1 to F0005-US-2 |
| F0006   | Delete account          | Delete the account and everything linked to it                                  | F0006-US-1               |
| F0007   | My devices              | See and sign out signed-in browsers                                             | F0007-US-1 to F0007-US-2 |

### 1.7 Key Terms

| Term            | Meaning                                                                                                                                                      |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Session         | One signed-in browser. A row in `sessions`. The browser holds a random ID in the `sid` cookie, and the database stores only its hash                         |
| Rotation        | Replacing a session with a brand-new one (new ID, new CSRF secret). It happens on sign-in and on change password                                             |
| CSRF token      | A value the frontend gets from `GET /api/auth/session` and sends in the `X-CSRF-Token` header with every POST, PATCH or DELETE. Other websites can't read it |
| Pending sign-up | A sign-up whose email code hasn't been typed yet. It is found by the `signup_token` cookie, never by email                                                   |
| OTP / code      | A 6-digit, single-use code sent by email. It lives 10 minutes                                                                                                |
| Decoy reset     | A password-reset row for an email with no account. It behaves exactly like a real one, but no email is sent                                                  |
| Lockout         | Sign-in refused for a while after 5 wrong passwords in a row                                                                                                 |
| Outbox          | The `email_outbox` table. Requests queue emails there, and the worker sends them                                                                             |
| Remember me     | Makes the session last 30 days (7 days idle) instead of 12 hours (1 hour idle)                                                                               |

---

## 2. User Stories

The stories are numbered in one sequence and grouped by feature. They are in **dependency order**: a story can
start only once every story above it is built or in progress. Every acceptance criterion of a story can be
checked as soon as that story and the ones above it are built: nothing waits for a later feature.

**Build rule:** a feature is finished (backend, frontend and its tests) before the next feature starts. The
numbered lines in each description are the user's own conditions. §4 turns them into functional
requirements (what the system must do), and §5 into testable acceptance criteria (how we prove it). Build status
is tracked in §6.10.

### F0000 — Foundations

Everything that works before anyone has an account: the API's safety net, the session check, CSRF, the email
outbox, and the website's shell.

| ID         | Title                                            | Description                                                                                                                                                                                                                                                                                                                                                                                                                                  | ACs          | Serving FRs       |
| ---------- | ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ----------------- |
| F0000-US-1 | The API says whether it's working                | **As anyone, I want the API to report whether it and its database are up, and to fail with a clear answer instead of crashing, so a problem is never mistaken for a broken site.**<br>1. A health check says whether the API and its database are up.<br>2. With the database down, every request gets a clear "try again" answer, and the API keeps running.<br>3. A malformed or oversized request, or an unknown URL, gets a clear error. | AC-1         | FR-1, FR-2        |
| F0000-US-2 | The app knows I'm a visitor                      | **As a visitor, I want the site to check who I am every time a page loads, so it shows me the right things.**<br>1. Signed out, I'm treated as anonymous but can still send forms.<br>2. The answer is never cached by the browser.                                                                                                                                                                                                          | AC-2         | FR-3, FR-41       |
| F0000-US-3 | Other websites can't act as me                   | **As anyone, I want requests from other websites refused, so a malicious page can't make changes using my cookies.**<br>1. Every change (POST, PATCH, DELETE) needs a secret token only this site can read.<br>2. A request from a foreign origin is refused even if it carries a token.                                                                                                                                                     | AC-3, AC-4   | FR-4, FR-5, FR-41 |
| F0000-US-4 | My emails arrive even if the mail server hiccups | **As anyone, I want my codes and notices delivered reliably, so a mail outage doesn't stop me.**<br>1. My request succeeds even when the mail server is down; the email goes out once it's back.<br>2. Codes aren't kept in the database after the email is sent.<br>3. A code that has already expired is never sent.                                                                                                                       | AC-5, AC-6   | FR-6, FR-7        |
| F0000-US-5 | I see a clear header and footer                  | **As a visitor, I want a consistent header and footer, so I always know where I am and where to start.**<br>1. The header shows the logo, **Sign in** and **Register**.<br>2. The footer is on every page.                                                                                                                                                                                                                                   | AC-74        | FR-42             |
| F0000-US-6 | Errors are clear, never broken pages             | **As anyone, I want a friendly page when something is wrong, so I know whether to wait or go elsewhere.**<br>1. Backend down: a "try again" message or page, not a crash.<br>2. Unknown URL: a "not found" page.                                                                                                                                                                                                                             | AC-75, AC-76 | FR-43             |

### F0001 — Sign up

| ID         | Title                                        | Description                                                                                                                                                                                                                                                                                                                                                                                                                                            | ACs                                                                  | Serving FRs                       |
| ---------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------- | --------------------------------- |
| F0001-US-1 | A visitor can sign up                        | **As a visitor, I want to create an account with my email and a password, so I can use the site.**<br>1. My email is cleaned up (spaces trimmed, lowercased).<br>2. My password must be 12–128 characters, must not be my email, and must not be in a known data breach. It is never trimmed.<br>3. If my email already has an account, I'm told to sign in.<br>4. No account exists until I prove my email.                                           | AC-7, AC-8, AC-9, AC-10, AC-11, AC-19, AC-77, AC-78                  | FR-8, FR-9, FR-10, FR-44          |
| F0001-US-2 | A visitor can verify their email with a code | **As a visitor, I want to type the 6-digit code from my email, so my account is created.**<br>1. A wrong code tells me how many tries I have left. The 5th wrong code makes me start again.<br>2. The code lives 10 minutes, and the whole sign-up 30 minutes.<br>3. I must finish in the browser where I started.<br>4. After verifying, I'm sent to sign in. I'm not signed in automatically.<br>5. If I refresh the page, I can continue verifying. | AC-12, AC-13, AC-14, AC-15, AC-16, AC-17, AC-18, AC-77, AC-79, AC-80 | FR-11, FR-12, FR-44, FR-45, FR-46 |
| F0001-US-3 | A visitor can ask for a new code             | **As a visitor, I want to request a new code if mine didn't arrive or expired, so I'm not stuck.**<br>1. I must wait 60 seconds between codes, and the button shows a countdown.<br>2. At most 3 code emails per hour go to one email.<br>3. A new code replaces the old one and gives me my tries back.                                                                                                                                               | AC-20, AC-21, AC-22, AC-23, AC-79                                    | FR-13, FR-14, FR-45               |

### F0002 — Sign in / sign out

| ID         | Title                                     | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | ACs                                                           | Serving FRs                             |
| ---------- | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | --------------------------------------- |
| F0002-US-1 | A visitor can sign in                     | **As a visitor, I want to sign in with my email and password, so I reach my account.**<br>1. Any failure shows the same message, "Invalid email or password.", which never says which part was wrong.<br>2. "Remember me" keeps me signed in for 30 days. Without it, closing the browser signs me out.<br>3. After signing in, I return to the page I came from, but only if it's a page on this site.<br>4. At most 10 browsers stay signed in; signing in on an 11th signs out the oldest.<br>5. Once signed in, every page knows my id, email and display name.<br>6. The sign-in page tells me why I'm there (email verified, password updated, session expired, signed out), and keeps an email I already typed elsewhere. | AC-24, AC-25, AC-26, AC-27, AC-28, AC-29, AC-30, AC-81, AC-82 | FR-3, FR-15, FR-16, FR-17, FR-18, FR-47 |
| F0002-US-2 | My account resists password guessing      | **As a user, I want my account to lock briefly after repeated wrong passwords, so nobody can guess it.**<br>1. 5 wrong passwords in a row lock sign-in for 1 minute, then 2, 4, 8… up to 60 minutes.<br>2. The lock message looks exactly like a wrong password.<br>3. A correct sign-in after the lock ends resets the counters.                                                                                                                                                                                                                                                                                                                                                                                                | AC-31, AC-32                                                  | FR-15, FR-19                            |
| F0002-US-3 | My session stays safe while I'm signed in | **As a user, I want my session to end by itself when it's old or unused, so a forgotten browser isn't a risk.**<br>1. A session ends after 12 hours (30 days with remember me), or after 1 hour of inactivity (7 days with remember me).<br>2. A copied old session cookie stops working after I sign in again.<br>3. Signing in gives me a new CSRF token, and old tokens stop working.<br>4. A disabled account is signed out everywhere on its next request.                                                                                                                                                                                                                                                                  | AC-33, AC-34, AC-35, AC-36, AC-37, AC-89                      | FR-20, FR-21, FR-22, FR-23, FR-50       |
| F0002-US-4 | The header shows I'm signed in            | **As a user, I want my avatar in the header with a small menu, so I can reach my account and sign out from any page.**<br>1. My avatar shows my initials: from my display name, or else my email's first letter.<br>2. It opens a menu with **Profile** and **Sign out**, by mouse or keyboard.<br>3. While the site is still checking, I see a placeholder, never the wrong buttons.                                                                                                                                                                                                                                                                                                                                            | AC-83, AC-84                                                  | FR-41, FR-48                            |
| F0002-US-5 | A user can sign out                       | **As a user, I want to sign out, so nobody can use my account from this browser.**<br>1. Signing out ends the session on the server, so a stolen copy of my cookie dies too.<br>2. Signing out twice is fine.<br>3. If signing out fails, I'm told and stay signed in, so I can retry.<br>4. After signing out, the Back button doesn't show my private data.<br>5. Signing out in one tab updates my other tabs.<br>6. One sign-out request can also end all my other sessions, or every session at once. (The devices list uses this, F0007-US-2.)                                                                                                                                                                             | AC-38, AC-39, AC-40, AC-41, AC-42, AC-43, AC-44, AC-85, AC-86 | FR-24, FR-25, FR-49                     |
| F0002-US-6 | Pages are only open to the right people   | **As a user, I want private pages to need sign-in and sign-in pages to skip me when I'm signed in, so I never land on the wrong page.**<br>1. Signed out, opening `/profile` sends me to sign in, and then back to `/profile`.<br>2. Signed in, opening `/signin`, `/signup` or `/forgot-password` sends me home.<br>3. If my session expired, I'm told so on the sign-in page.<br>4. If the backend is down, a private page shows the "try again" page.<br>5. `/profile` shows who I'm signed in as. Later features add their cards to it.                                                                                                                                                                                      | AC-87, AC-88, AC-89, AC-90                                    | FR-50                                   |

### F0003 — Forgot / reset password

| ID         | Title                                           | Description                                                                                                                                                                                                                                                                                                                                      | ACs                                      | Serving FRs               |
| ---------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------- | ------------------------- |
| F0003-US-1 | A visitor can ask to reset a forgotten password | **As a visitor, I want a reset code sent to my email, so I can get back in.**<br>1. The site answers exactly the same whether or not my email has an account.<br>2. Only my newest request works.<br>3. At most 3 reset emails per hour go to one email.                                                                                         | AC-45, AC-52, AC-91                      | FR-26, FR-51              |
| F0003-US-2 | A visitor can ask for a new reset code          | **As a visitor, I want to resend the reset code, so a lost email doesn't stop me.**<br>1. 60 seconds between codes.<br>2. At most 3 codes per reset request; after that I must start again.                                                                                                                                                      | AC-46                                    | FR-27, FR-51              |
| F0003-US-3 | A visitor can set a new password with the code  | **As a visitor, I want to enter the code and a new password, so my account is mine again.**<br>1. A wrong or expired code shows one message that never hints whether the account exists.<br>2. A bad new password doesn't use up a code try.<br>3. Success signs out every device, clears any lock, emails me a notice, and sends me to sign in. | AC-47, AC-48, AC-49, AC-50, AC-51, AC-92 | FR-8, FR-28, FR-29, FR-52 |

### F0004 — Change password

| ID         | Title                            | Description                                                                                                                                                                                                                                                                                                                                                                                                                                               | ACs                                             | Serving FRs                      |
| ---------- | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | -------------------------------- |
| F0004-US-1 | A user can change their password | **As a user, I want to change my password by confirming the current one, so I can keep my account secure.**<br>1. A wrong current password is shown under that field, and I stay signed in.<br>2. 5 wrong current passwords sign me out everywhere.<br>3. The new password must differ from the current one and follow the sign-up rules.<br>4. Success signs out my other devices, keeps me signed in here with a fresh session, and emails me a notice. | AC-53, AC-54, AC-55, AC-56, AC-57, AC-58, AC-93 | FR-8, FR-30, FR-31, FR-32, FR-53 |

### F0005 — Profile

| ID         | Title                                  | Description                                                                                                                                                                                                                                                                                                                                      | ACs                                             | Serving FRs                       |
| ---------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------- | --------------------------------- |
| F0005-US-1 | A user can create a profile            | **As a user, I want to create a profile with a display name, username and bio, so I have a public identity.**<br>1. Display name: 1–50 characters, spaces tidied.<br>2. Username: 3–30 characters, `a-z 0-9 _`, lowercased, unique, not reserved.<br>3. Bio: up to 280 characters, optional.<br>4. My avatar initials change to my display name. | AC-59, AC-60, AC-61, AC-62, AC-63, AC-66, AC-94 | FR-30, FR-33, FR-34, FR-54        |
| F0005-US-2 | A user can view and edit their profile | **As a user, I want to see and change my profile, so it stays up to date.**<br>1. I can change one field or several, but not zero.<br>2. Whatever I type in my bio is shown as plain text.                                                                                                                                                       | AC-59, AC-62, AC-64, AC-65, AC-66, AC-94        | FR-30, FR-33, FR-34, FR-35, FR-54 |

### F0006 — Delete account

| ID         | Title                           | Description                                                                                                                                                                                                                                                                           | ACs                        | Serving FRs                |
| ---------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- | -------------------------- |
| F0006-US-1 | A user can delete their account | **As a user, I want to permanently delete my account, so my data is gone.**<br>1. I must type my password and the word `DELETE`.<br>2. Everything linked to me is removed: sessions, profile, resets.<br>3. I get a goodbye email, and I can sign up again with the same email later. | AC-67, AC-68, AC-69, AC-95 | FR-30, FR-31, FR-36, FR-55 |

### F0007 — My devices

| ID         | Title                                     | Description                                                                                                                                                                                                                                                                                                                                                                    | ACs                        | Serving FRs                |
| ---------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------- | -------------------------- |
| F0007-US-1 | A user can see where they're signed in    | **As a user, I want a list of my signed-in browsers, so I can spot one I don't recognise.**<br>1. Each shows browser, IP address, and when it was last active.<br>2. The browser I'm using is marked **This device**.                                                                                                                                                          | AC-70, AC-96               | FR-30, FR-37, FR-56        |
| F0007-US-2 | A user can sign out devices from the list | **As a user, I want to sign out any device from my list, so I can cut off a lost laptop.**<br>1. Each row has its own **Sign out**, and I can only sign out my own devices.<br>2. Signing out the device I'm using signs me out.<br>3. One button signs out all my other devices at once. It uses sign-out's "others" option from F0002-US-5; this story adds only the button. | AC-71, AC-72, AC-73, AC-97 | FR-24, FR-30, FR-38, FR-57 |

**Note on cross-cutting criteria.** AC-98 to AC-108 (§5.3) apply to **every** story above, so they are not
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
   - **Right code** → the `users` row is created with the stored password hash, the pending row is deleted,
     the cookie is cleared, and the answer is `200 { redirect: '/signin' }`.
   - **Someone verified the same email first in another browser** → the database's unique email rule
     refuses it, and the answer is `409 ACCOUNT_EXISTS`.
10. **The page sends the visitor to `/signin?verified=1`**, with the banner "Email verified — please sign in".
    The visitor is **not** signed in automatically.

**Resending the code** (F0001-US-3):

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
   F0002-US-5) and shows the toast "Signed out of N devices". No new endpoint is needed.

### 3.11 The full journey (used as the final walkthrough)

Sign up → read the code in Mailpit → verify → sign in with remember me → create a profile → change the
password → list devices → sign out the others → sign out → forgot password → reset → sign in with the new
password → delete the account → sign up again with the same email.

---

## 4. Functional Requirements

Each requirement says what the system must do, in the form **WHEN / WHILE / IF … THEN the system must …**, followed
by numbered details, **WHY** it matters, and an _EXAMPLE_. Requirements are split by layer, then grouped by the
story they serve, in story order. A requirement that serves several stories sits once, under its lowest-numbered
story, with a one-line pointer from every other story it serves. **Verified By** lists the acceptance criteria
(§5) that prove it.

### 4.1 Backend FRs (API & Data)

#### Serving F0000-US-1 — The API says whether it's working (F0000)

| ID   | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | User Story | Verified By                  |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- | ---------------------------- |
| FR-1 | **Health check**<br>WHEN `GET /api/health` is called, the system must answer 200 `{ status: 'ok' }` if it can reach the database, and 503 `SERVICE_UNAVAILABLE` if it cannot.<br>1. The check runs a real query, not just a process ping.<br>2. It needs no session and no CSRF token.<br>WHY: A health check that only proves the process is alive would report "ok" while every real request fails.<br>_EXAMPLE: Postgres is stopped → `GET /api/health` returns 503 as JSON, and the API process is still running._                                                                                                                                                                                                                                                                                                               | F0000-US-1 | AC-1                         |
| FR-2 | **Safe failure and one error shape**<br>IF a request fails for any reason, THEN the system must answer with JSON in the shape `{ error: { code, message, fields?, attemptsLeft?, retryAfter? } }` and keep running.<br>1. Database unreachable → 503 `SERVICE_UNAVAILABLE`.<br>2. Malformed JSON → 400 `INVALID_JSON`. Body over 10 kB → 413 `PAYLOAD_TOO_LARGE`. Unknown route → 404 `NOT_FOUND`.<br>3. Every body is checked strictly: an unknown key gives 400 `VALIDATION_ERROR`, with `fields` naming each bad field.<br>4. A client mistake never produces a 500, and a stack trace never reaches the response.<br>WHY: The frontend reacts to `code`, so one predictable shape keeps every page's error handling the same.<br>_EXAMPLE: `POST /api/auth/signin` with the body `{"email":` → 400 `INVALID_JSON`, not a crash._ | F0000-US-1 | AC-1, AC-100, AC-101, AC-102 |

#### Serving F0000-US-2 — The app knows I'm a visitor (F0000)

| ID   | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | User Story             | Verified By         |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- | ------------------- |
| FR-3 | **Session check**<br>WHEN `GET /api/auth/session` is called, the system must say who the browser is and hand it a CSRF token.<br>1. Signed out → 200 `{ authenticated: false, csrfToken }`, and a `csrf_anon` cookie (HttpOnly) is set if the browser has none.<br>2. Signed in → 200 `{ authenticated: true, user: { id, email, displayName }, csrfToken }`. `displayName` is `null` until a profile exists.<br>3. The answer always carries `Cache-Control: no-store`.<br>WHY: Every page load asks this one question, so it must be cheap, uncached and never wrong.<br>_EXAMPLE: A brand-new browser gets `{ authenticated: false, csrfToken: "…" }` and a `csrf_anon` cookie._ | F0000-US-2, F0002-US-1 | AC-2, AC-30, AC-105 |

#### Serving F0000-US-3 — Other websites can't act as me (F0000)

| ID   | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | User Story | Verified By |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ----------- |
| FR-4 | **CSRF token on every change**<br>WHEN a POST, PATCH or DELETE request arrives, the system must refuse it with 403 `CSRF_FAILED` unless its `X-CSRF-Token` header matches the secret of this browser.<br>1. Signed out, the secret lives in the `csrf_anon` cookie. Signed in, it belongs to the session.<br>2. Signing in creates a new secret, so a token from before sign-in stops working.<br>3. A refused request changes nothing.<br>WHY: Cookies are sent automatically by the browser; a token that only this site can read proves the request came from this site.<br>_EXAMPLE: A token copied from browser A and sent from browser B → 403 `CSRF_FAILED`._ | F0000-US-3 | AC-3, AC-37 |
| FR-5 | **Foreign origin refused**<br>IF a changing request carries an `Origin` header that is not this site's, THEN the system must refuse it with 403 `CSRF_FAILED`, even when its token is valid.<br>WHY: A second, independent check in case a token ever leaks.<br>_EXAMPLE: `Origin: https://evil.example` with a valid token → 403._                                                                                                                                                                                                                                                                                                                                  | F0000-US-3 | AC-4        |

#### Serving F0000-US-4 — My emails arrive even if the mail server hiccups (F0000)

| ID   | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | User Story | Verified By |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- | ----------- |
| FR-6 | **Email outbox**<br>WHEN the system needs to send an email, it must write it to the outbox in the same transaction as the change that caused it, and a worker must send it later.<br>1. The user's request succeeds even if the mail server is down.<br>2. A failed send is retried with a growing delay (`next_attempt_at`).<br>3. Once the mail server is back, the email goes out.<br>WHY: Sending inside the request would make sign-up fail whenever the mail server hiccups.<br>_EXAMPLE: Mailpit is stopped, a visitor signs up → 201; the code arrives once Mailpit starts again._ | F0000-US-4 | AC-5        |
| FR-7 | **Codes leave no trace**<br>WHEN an email that contains a code is sent, the system must empty its stored payload, and IF the code has already expired, THEN it must not send it at all.<br>1. After a send, the outbox row is `sent` with payload `{}`.<br>2. A code past its expiry is marked `failed` and never sent.<br>WHY: A database leak must not expose codes, and an email with a dead code only confuses the user.<br>_EXAMPLE: A `signup_otp` row whose code expired while the mail server was down ends as `failed`, unsent._                                                  | F0000-US-4 | AC-6        |

#### Serving F0001-US-1 — A visitor can sign up (F0001)

| ID    | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | User Story                         | Verified By                    |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | ------------------------------ |
| FR-8  | **Email and password rules**<br>WHEN an email or a new password is submitted, the system must clean and check it before anything is saved.<br>1. Email: spaces trimmed, lowercased, and a valid address.<br>2. Password: 12–128 characters, never trimmed, not equal to the email, and not found in a known data breach (Have I Been Pwned).<br>3. A failing field returns 400 `VALIDATION_ERROR` with a message in `fields`, and nothing is saved.<br>WHY: One set of rules for sign-up, reset and change, so a password allowed in one place is allowed in all.<br>_EXAMPLE: `"  Alice@Example.com "` is stored as `alice@example.com`; the password `"password1234"` → "This password has appeared in a data breach. Choose another."_                               | F0001-US-1, F0003-US-3, F0004-US-1 | AC-7, AC-8, AC-9, AC-48, AC-55 |
| FR-9  | **Pending sign-up**<br>WHEN a new email signs up with a valid password, the system must hold a pending sign-up, email a 6-digit code, and create no account yet.<br>1. Answer 201 `{ message, next: 'verify-email' }`.<br>2. Set the `signup_token` cookie: HttpOnly, `Path=/api/auth`, `Max-Age=1800`.<br>3. Store only hashes of the password, the code and the token. Queue a `signup_otp` email.<br>4. Signing up again in the same browser replaces its pending row. Another browser's sign-up with the same email does not touch it.<br>WHY: An account that nobody verified must never exist, or anyone could claim someone else's email.<br>_EXAMPLE: An attacker signs up with the victim's email elsewhere; the victim can still verify with their own code._ | F0001-US-1                         | AC-10, AC-19                   |
| FR-10 | **Email already registered**<br>IF the email already has an account, THEN the system must answer 409 `ACCOUNT_EXISTS` and create no pending sign-up.<br>_EXAMPLE: Signing up as an existing user → 409, and the page offers "Sign in instead"._                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | F0001-US-1                         | AC-11                          |

#### Serving F0001-US-2 — A visitor can verify their email with a code (F0001)

| ID    | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | User Story | Verified By                |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- | -------------------------- |
| FR-11 | **Code check**<br>WHEN a code is sent to `POST /api/auth/verify-email`, the system must check it against the pending sign-up of this browser's `signup_token`.<br>1. A wrong code → 400 `WRONG_CODE` with `attemptsLeft` (4, 3, 2, 1).<br>2. The 5th wrong code → 400 `INVALID_OR_EXPIRED_CODE`; the pending row is deleted and the cookie cleared.<br>3. A code older than 10 minutes counts as a wrong try.<br>4. A sign-up older than 30 minutes, or a browser with no `signup_token` → 400 `INVALID_OR_EXPIRED_CODE` "This sign up has expired. Please start again."<br>WHY: Five tries at a 6-digit code make guessing hopeless; tying the code to the cookie stops it being used from another browser.<br>_EXAMPLE: The 3rd wrong code returns `attemptsLeft: 2`._ | F0001-US-2 | AC-12, AC-13, AC-14, AC-15 |
| FR-12 | **Account creation**<br>WHEN the right code is sent, the system must create the account exactly once, and must not sign the user in.<br>1. Answer 200 `{ message, redirect: '/signin' }`, delete the pending row, and clear the cookie.<br>2. No `sid` cookie is set.<br>3. Two verifies racing for one email or one browser produce exactly one account; the loser gets 409 `ACCOUNT_EXISTS` or 400.<br>WHY: Making the user sign in once proves they know the password they just chose.<br>_EXAMPLE: The same right code sent twice at the same moment → one 200, one 400, one account._                                                                                                                                                                               | F0001-US-2 | AC-16, AC-17, AC-18        |

#### Serving F0001-US-3 — A visitor can ask for a new code (F0001)

| ID    | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | User Story | Verified By         |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------- |
| FR-13 | **Resend code**<br>WHEN `POST /api/auth/resend-otp` is called, the system must send a new code that replaces the old one, at most once every 60 seconds.<br>1. Within 60 seconds → 429 `RESEND_TOO_SOON` with `retryAfter` in seconds.<br>2. Otherwise → 200 "We sent a new code."; the old code stops working and the attempts go back to 0.<br>3. No pending sign-up for this cookie → 400 `INVALID_OR_EXPIRED_CODE`, and the cookie is cleared.<br>_EXAMPLE: Resend after 61 seconds → the old code fails, the new one works._ | F0001-US-3 | AC-20, AC-21, AC-23 |
| FR-14 | **Code emails per email address**<br>IF 3 code emails have already gone to one email address in the last hour, THEN the system must refuse a 4th with 429 `RATE_LIMITED`, whether it comes from sign-up or resend.<br>WHY: Stops the site being used to flood someone's inbox.<br>_EXAMPLE: Sign-up plus 2 resends, then a 3rd resend → 429._                                                                                                                                                                                     | F0001-US-3 | AC-22               |

#### Serving F0002-US-1 — A visitor can sign in (F0002)

_Also served by FR-3 (Session check), listed under F0000-US-2._

| ID    | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | User Story             | Verified By          |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- | -------------------- |
| FR-15 | **One answer for every failed sign-in**<br>WHEN `POST /api/auth/signin` fails, the system must answer 401 `INVALID_CREDENTIALS` "Invalid email or password." with an identical body, whatever the reason.<br>1. Unknown email, wrong password, locked account and disabled account all look the same.<br>2. An unknown email still spends the time of a password check, so response times don't reveal which emails exist.<br>WHY: Any difference would let an attacker list the site's users.<br>_EXAMPLE: The median response time for an unknown email is within about 2× of a wrong password._ | F0002-US-1, F0002-US-2 | AC-24, AC-25         |
| FR-16 | **Session on sign-in**<br>WHEN the credentials are right, the system must create a session and set the `sid` cookie.<br>1. Answer 200 `{ user, csrfToken, redirect }`. The session ID is never in the body, and only its hash is stored.<br>2. `sid` is HttpOnly, Secure, SameSite=Lax, `Path=/`.<br>3. Without remember me, `sid` has no `Max-Age` (it ends with the browser). With remember me, `Max-Age` and `expires_at` are about 30 days.<br>_EXAMPLE: Remember me ticked → `Max-Age=2592000`._                                                                                              | F0002-US-1             | AC-26, AC-27, AC-104 |
| FR-17 | **Safe return address**<br>WHEN sign-in succeeds, the system must return `redirect` set to `returnTo` only if it is a path on this site; otherwise to `/`.<br>WHY: An open redirect would let a phishing link send users to a fake site straight after a real sign-in.<br>_EXAMPLE: `returnTo=//evil.com` → `redirect: '/'`; `returnTo=/profile?tab=security` is kept._                                                                                                                                                                                                                            | F0002-US-1             | AC-28                |
| FR-18 | **At most 10 sessions**<br>IF a user signs in while 10 sessions already exist, THEN the system must delete the oldest so exactly 10 remain.<br>_EXAMPLE: The 11th browser signs in → the 1st is signed out._                                                                                                                                                                                                                                                                                                                                                                                       | F0002-US-1             | AC-29                |

#### Serving F0002-US-2 — My account resists password guessing (F0002)

_Also served by FR-15 (One answer for every failed sign-in), listed under F0002-US-1._

| ID    | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | User Story | Verified By  |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------ |
| FR-19 | **Lock after repeated wrong passwords**<br>WHEN an account gets 5 wrong passwords in a row, the system must lock sign-in for it, doubling the lock each time.<br>1. Locks last 1, 2, 4, 8… minutes, at most 60 (`locked_until`, `lock_count`).<br>2. During a lock even the right password is refused, with the same answer as FR-15.<br>3. A successful sign-in after the lock ends resets the counters.<br>_EXAMPLE: 5 wrong passwords, then the right one → still 401; 1 minute later the right one → 200._ | F0002-US-2 | AC-31, AC-32 |

#### Serving F0002-US-3 — My session stays safe while I'm signed in (F0002)

| ID    | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                  | User Story | Verified By  |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- | ------------ |
| FR-20 | **New session on every sign-in**<br>WHEN a browser that already has a session signs in, the system must delete the old session and create a new one.<br>1. Replaying the old `sid` value is treated as anonymous, and its cookie is cleared.<br>2. The new session has a new CSRF secret (FR-4).<br>WHY: Stops session fixation: a cookie planted before sign-in is useless after it.<br>_EXAMPLE: The `sid` copied before sign-in is anonymous afterwards._ | F0002-US-3 | AC-33, AC-37 |
| FR-21 | **Session expiry**<br>WHILE a session exists, the system must end it once it passes its absolute or idle limit.<br>1. Absolute: 12 hours, or 30 days with remember me. Idle: 1 hour, or 7 days with remember me.<br>2. An ended session is anonymous and its row is deleted.<br>_EXAMPLE: A session last used 61 minutes ago (no remember me) → anonymous._                                                                                                  | F0002-US-3 | AC-34        |
| FR-22 | **Disabled account signed out**<br>IF a request arrives with the session of a disabled account, THEN the system must treat it as anonymous and delete all of that user's sessions.<br>_EXAMPLE: An admin disables a user → their next request, on any device, is anonymous._                                                                                                                                                                                 | F0002-US-3 | AC-35        |
| FR-23 | **Cheap activity tracking**<br>WHEN a signed-in request arrives, the system must update the session's `last_seen_at` at most once a minute.<br>WHY: Writing on every request would load the database for no gain.<br>_EXAMPLE: 2 requests 10 seconds apart → 1 update._                                                                                                                                                                                      | F0002-US-3 | AC-36        |

#### Serving F0002-US-5 — A user can sign out (F0002)

| ID    | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | User Story             | Verified By                |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------- | -------------------------- |
| FR-24 | **Sign out**<br>WHEN `POST /api/auth/signout` is called, the system must end the sessions named by `scope`.<br>1. `this` (default) → this session; "You are signed out." The cookie is cleared with the same attributes it was set with.<br>2. `others` → every other session of the user; "Signed out of your other devices." with `revokedCount`.<br>3. `all` → every session of the user.<br>4. The session row is deleted, so a copied cookie dies too.<br>_EXAMPLE: Signed in on 2 browsers, `scope: 'others'` → `revokedCount: 1`, and this browser stays signed in._                                  | F0002-US-5, F0007-US-2 | AC-38, AC-39, AC-40, AC-44 |
| FR-25 | **Sign-out edge cases**<br>IF sign-out is called in an unusual state, THEN the system must answer predictably.<br>1. No session and no CSRF header → 200 "Already signed out."<br>2. A valid session still needs the CSRF token; without it → 403, and the session is untouched.<br>3. An unknown `scope` → 400 `fields.scope`. `GET` → 404 (POST only).<br>4. Database down → 503, and the cookie is **not** cleared, so the user can retry.<br>WHY: Signing out twice must be harmless, but a link must never sign anyone out.<br>_EXAMPLE: `<img src="/api/auth/signout">` on another site does nothing._ | F0002-US-5             | AC-41, AC-42, AC-43, AC-44 |

#### Serving F0003-US-1 — A visitor can ask to reset a forgotten password (F0003)

| ID    | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | User Story | Verified By  |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------ |
| FR-26 | **Reset request**<br>WHEN `POST /api/auth/forgot-password` is called, the system must answer an identical 202 and set the `reset_token` cookie, whether or not the email has an account.<br>1. A real, active account gets a reset row and a code email.<br>2. An unknown email or a disabled account gets a decoy row (`user_id` NULL) and no email.<br>3. A newer request replaces older ones; only the newest code works.<br>4. At most 3 reset emails per email address per hour.<br>WHY: The page must not reveal which emails have accounts.<br>_EXAMPLE: `nobody@example.com` gets the same 202 body and cookie attributes as a real user._ | F0003-US-1 | AC-45, AC-52 |

#### Serving F0003-US-2 — A visitor can ask for a new reset code (F0003)

| ID    | Requirement                                                                                                                                                                                                                                                                                                                                                                                                     | User Story | Verified By |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ----------- |
| FR-27 | **Resend reset code**<br>WHEN `POST /api/auth/forgot-password/resend` is called, the system must send a new code at most once every 60 seconds, and at most 3 codes per reset request.<br>1. Too soon → 429 `RESEND_TOO_SOON`, for real and decoy resets alike.<br>2. A 4th code → 429 `RATE_LIMITED`; the user must start again.<br>_EXAMPLE: Resend 10 seconds after the first code → 429 with `retryAfter`._ | F0003-US-2 | AC-46       |

#### Serving F0003-US-3 — A visitor can set a new password with the code (F0003)

_Also served by FR-8 (Email and password rules), listed under F0001-US-1._

| ID    | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | User Story | Verified By         |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------- |
| FR-28 | **Reset code check**<br>WHEN a code is sent to `POST /api/auth/reset-password`, the system must answer every failure with the same 400 `INVALID_OR_EXPIRED_CODE` "The code is wrong or has expired."<br>1. No `attemptsLeft` is ever given.<br>2. After 5 wrong codes the reset row is deleted.<br>3. A used code, an expired code or reset, or an account deleted since the request, gets the same answer.<br>WHY: Real and decoy resets must be indistinguishable.<br>_EXAMPLE: A wrong code on a decoy reset returns exactly what a wrong code on a real one does._                          | F0003-US-3 | AC-47, AC-50        |
| FR-29 | **Reset completion**<br>WHEN the right code and a valid new password are sent, the system must set the password and secure the account.<br>1. A new password that breaks FR-8 → 400 with a field error, and the attempt counter is unchanged.<br>2. On success: every session is deleted, the lock counters are reset, a `password_changed` email is queued.<br>3. Answer 200 `{ message, redirect: '/signin' }`. No `sid` is set.<br>WHY: Whoever had the old password must be thrown out everywhere.<br>_EXAMPLE: A locked-out user resets → the lock is gone and the new password signs in._ | F0003-US-3 | AC-48, AC-49, AC-51 |

#### Serving F0004-US-1 — A user can change their password (F0004)

_Also served by FR-8 (Email and password rules), listed under F0001-US-1._

| ID    | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | User Story                                                             | Verified By         |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------- |
| FR-30 | **Account routes need a session**<br>WHEN a request reaches `/api/account/...` or `/api/profile`, the system must refuse it with 401 `UNAUTHENTICATED` unless it has a valid session.<br>1. The user ID always comes from the session, never from the body, URL or headers.<br>2. A refused request saves nothing.<br>_EXAMPLE: `PATCH /api/profile` with `{ "userId": "…" }` → 400; it can never edit another user._                                                                                                                                                                                                                              | F0004-US-1, F0005-US-1, F0005-US-2, F0006-US-1, F0007-US-1, F0007-US-2 | AC-53, AC-98, AC-99 |
| FR-31 | **Current password check**<br>WHEN an account action needs the current password, the system must check it and count wrong answers.<br>1. Wrong → 401 `WRONG_PASSWORD` "Your current password is incorrect." The user stays signed in, and `failed_attempts` goes up by 1.<br>2. The 5th wrong one deletes every session and answers 401 `UNAUTHENTICATED` "Too many wrong attempts. You've been signed out."<br>WHY: Someone at an unlocked laptop must not be able to guess the password forever.<br>_EXAMPLE: Used by change password and by delete account._                                                                                    | F0004-US-1, F0006-US-1                                                 | AC-54, AC-58, AC-67 |
| FR-32 | **Change password**<br>WHEN `POST /api/account/password` has the right current password and a valid new one, the system must change it and rotate this session.<br>1. The new password must follow FR-8 and differ from the current one ("Choose a password you are not using now.").<br>2. Every other session is deleted. This session gets a new `sid` and a new `csrfToken`, keeping its `expires_at` and remember me.<br>3. A `password_changed` email is queued.<br>4. Two changes sent at the same moment on one session: one 200, the other 401.<br>_EXAMPLE: Signed in on 2 browsers → after the change, the other browser is anonymous._ | F0004-US-1                                                             | AC-55, AC-56, AC-57 |

#### Serving F0005-US-1 — A user can create a profile (F0005)

_Also served by FR-30 (Account routes need a session), listed under F0004-US-1._

| ID    | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | User Story             | Verified By                |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- | -------------------------- |
| FR-33 | **Profile fields**<br>WHEN a profile is read, created or edited, the system must clean and check its fields.<br>1. `GET /api/profile` → 200 `{ profile }`, `null` if there is none.<br>2. Display name: 1–50 characters, spaces tidied, no invisible characters.<br>3. Username: 3–30 characters, `a-z 0-9 _`, lowercased, not reserved (such as `admin`).<br>4. Bio: up to 280 characters, optional; only spaces becomes `null`. Stored exactly as typed, never as HTML.<br>5. The new display name shows in `GET /api/auth/session`.<br>_EXAMPLE: `"  Alice   Smith "` → `"Alice Smith"`; `"Alice_01"` → `"alice_01"`._ | F0005-US-1, F0005-US-2 | AC-59, AC-60, AC-63, AC-66 |
| FR-34 | **Create profile**<br>WHEN `POST /api/profile` is called, the system must create the user's one profile with a unique username.<br>1. Success → 201 `{ profile }`.<br>2. A second profile → 409 `PROFILE_EXISTS`.<br>3. A username another user has, in any case → 409 `USERNAME_TAKEN` "That username is taken." (also on edit).<br>_EXAMPLE: Bob owns `alice_01`; Alice tries `ALICE_01` → 409._                                                                                                                                                                                                                        | F0005-US-1, F0005-US-2 | AC-61, AC-62               |

#### Serving F0005-US-2 — A user can view and edit their profile (F0005)

_Also served by FR-30 (Account routes need a session), listed under F0004-US-1._

_Also served by FR-33 (Profile fields), listed under F0005-US-1._

_Also served by FR-34 (Create profile), listed under F0005-US-1._

| ID    | Requirement                                                                                                                                                                                                                                                                                                     | User Story | Verified By  |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------ |
| FR-35 | **Edit profile**<br>WHEN `PATCH /api/profile` is called, the system must change only the fields sent.<br>1. At least 1 of the 3 fields; `{}` or an unknown key → 400, and nothing changes.<br>2. No profile yet → 404 `PROFILE_NOT_FOUND`.<br>_EXAMPLE: `{ "bio": "Hi" }` changes the bio and leaves the rest._ | F0005-US-2 | AC-64, AC-65 |

#### Serving F0006-US-1 — A user can delete their account (F0006)

_Also served by FR-30 (Account routes need a session), listed under F0004-US-1._

_Also served by FR-31 (Current password check), listed under F0004-US-1._

| ID    | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                     | User Story | Verified By  |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------ |
| FR-36 | **Delete account**<br>WHEN `DELETE /api/account` has the right password (FR-31), the system must delete the user and everything linked to them.<br>1. Profile, sessions and resets go with the user.<br>2. An `account_deleted` email is still sent.<br>3. Answer 200 `{ message, redirect: '/' }`, and clear the cookie.<br>4. The email can sign up again later.<br>_EXAMPLE: After deleting, the same email signs up and verifies normally._ | F0006-US-1 | AC-68, AC-69 |

#### Serving F0007-US-1 — A user can see where they're signed in (F0007)

_Also served by FR-30 (Account routes need a session), listed under F0004-US-1._

| ID    | Requirement                                                                                                                                                                                                                                                                             | User Story | Verified By |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ----------- |
| FR-37 | **Devices list**<br>WHEN `GET /api/account/sessions` is called, the system must list the user's own sessions.<br>1. Each item: `id, ip, userAgent, rememberMe, createdAt, lastSeenAt, current`.<br>2. Exactly one has `current: true`.<br>_EXAMPLE: Signed in on 2 browsers → 2 items._ | F0007-US-1 | AC-70       |

#### Serving F0007-US-2 — A user can sign out devices from the list (F0007)

_Also served by FR-24 (Sign out), listed under F0002-US-5._

_Also served by FR-30 (Account routes need a session), listed under F0004-US-1._

| ID    | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | User Story | Verified By         |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------- |
| FR-38 | **Sign out one device**<br>WHEN `DELETE /api/account/sessions/:id` is called, the system must end that session only if it belongs to the user.<br>1. Another device → 200 `{ message, signedOutHere: false }`.<br>2. This device → 200 `{ signedOutHere: true }`, and `sid` is cleared.<br>3. Another user's session or an unknown UUID → the same 404 `SESSION_NOT_FOUND`. A non-UUID → 400.<br>WHY: The 404 must not reveal that another user's session exists.<br>_EXAMPLE: A random UUID and someone else's session ID get identical answers._ | F0007-US-2 | AC-71, AC-72, AC-73 |

#### Serving all stories (cross-cutting)

| ID    | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | User Story  | Verified By            |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------- | ---------------------- |
| FR-39 | **Rate limits**<br>IF a limit in §6.5 is exceeded, THEN the system must answer 429 `RATE_LIMITED` with a `Retry-After` header and `retryAfter` in the body.<br>1. Limits are counted per IP, email, cookie or user, as §6.5 lists.<br>2. All limits are multiplied by `RATE_LIMIT_MULTIPLIER` (100 in tests).<br>_EXAMPLE: The 21st sign-in from one IP within 15 minutes → 429._                                                                                                                                                                      | All stories | AC-103                 |
| FR-40 | **Secrets stay secret**<br>WHILE the system stores or sends anything sensitive, it must protect it.<br>1. Passwords only as argon2id hashes. Session IDs, codes and tokens only as hashes.<br>2. Every cookie: HttpOnly, Secure (localhost allowed), SameSite=Lax, and the Path from §6.7. Clearing uses the same attributes.<br>3. Every auth, account and profile response: `Cache-Control: no-store`.<br>4. No log line prints a password, code, token, cookie or body.<br>_EXAMPLE: A database dump shows no usable password, code or session ID._ | All stories | AC-104, AC-105, AC-106 |

### 4.2 Frontend FRs (UI & User Interactions)

#### Serving F0000-US-2 — The app knows I'm a visitor (F0000)

| ID    | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | User Story                         | Verified By  |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | ------------ |
| FR-41 | **Session state in the browser**<br>WHEN any page loads, the system must ask `GET /api/auth/session` and use the answer everywhere.<br>1. The answer is cached in one place (React Query) and refetched when the tab regains focus.<br>2. Every changing request sends the `csrfToken` as `X-CSRF-Token`, with cookies included.<br>3. While the answer is unknown, nothing that depends on it is shown.<br>_EXAMPLE: Signing out in tab A changes tab B's header when tab B gets focus._ | F0000-US-2, F0000-US-3, F0002-US-4 | AC-83, AC-86 |

#### Serving F0000-US-3 — Other websites can't act as me (F0000)

_Also served by FR-41 (Session state in the browser), listed under F0000-US-2._

#### Serving F0000-US-5 — I see a clear header and footer (F0000)

| ID    | Requirement                                                                                                                                                                                                                                                                                   | User Story | Verified By |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ----------- |
| FR-42 | **Header and footer**<br>WHEN any page is shown, the system must show the header and the footer.<br>1. Logo on the left. Signed out: **Sign in** and **Register** on the right.<br>2. The footer is on every page.<br>_EXAMPLE: `/` for a visitor shows Sign in and Register, and no avatar._ | F0000-US-5 | AC-74       |

#### Serving F0000-US-6 — Errors are clear, never broken pages (F0000)

| ID    | Requirement                                                                                                                                                                                                                                                                                                                                                                                       | User Story | Verified By  |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------ |
| FR-43 | **Friendly error pages**<br>IF the backend is down or the URL is unknown, THEN the system must show a clear page, never a crash.<br>1. A failed API call shows "Something went wrong on our side…".<br>2. `/service-unavailable` explains the problem and has a **Try again** button.<br>3. An unknown URL shows the not-found page with a link home.<br>_EXAMPLE: `/nope` → the not-found page._ | F0000-US-6 | AC-75, AC-76 |

#### Serving F0001-US-1 — A visitor can sign up (F0001)

| ID    | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | User Story             | Verified By  |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- | ------------ |
| FR-44 | **Sign-up form**<br>WHEN a visitor submits `/signup`, the system must check the form, send it, and show the code dialog on 201.<br>1. Email, password and confirmation; a mismatch is shown under the confirmation and nothing is sent.<br>2. The button is disabled while waiting.<br>3. 409 → the message plus "Sign in instead" linking to `/signin?email=…`. 429 → "Try again in N minutes" from `retryAfter`. Field errors under their fields.<br>4. Blocked cookies are detected and explained before submitting.<br>_EXAMPLE: An existing email → "Sign in instead" opens sign-in with the email filled in._ | F0001-US-1, F0001-US-2 | AC-77, AC-78 |

#### Serving F0001-US-2 — A visitor can verify their email with a code (F0001)

_Also served by FR-44 (Sign-up form), listed under F0001-US-1._

| ID    | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | User Story             | Verified By  |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------- | ------------ |
| FR-45 | **Code dialog**<br>WHEN the code dialog is open, the system must let the visitor verify, resend, or go back.<br>1. A wrong code → "Wrong code. N attempts left."; the input is cleared and focused.<br>2. The right code → `/signin?verified=1`.<br>3. **Resend** is disabled with a 60-second countdown, measured from an end time so it stays correct, then shows "We sent a new code."<br>4. "Wrong email? Go back" closes the dialog and focuses the email field. Esc first asks "Leave verification?"<br>_EXAMPLE: After resending, the button reads "Resend in 59s", "58s", …_ | F0001-US-2, F0001-US-3 | AC-77, AC-79 |
| FR-46 | **Continue after refresh**<br>WHEN `/signup` loads while a sign-up is pending in this tab, the system must offer to continue it.<br>1. Only the pending email is kept, in `sessionStorage`.<br>2. "Continue verifying alice@…" reopens the dialog.<br>_EXAMPLE: Refreshing during verification doesn't lose the sign-up._                                                                                                                                                                                                                                                            | F0001-US-2             | AC-80        |

#### Serving F0001-US-3 — A visitor can ask for a new code (F0001)

_Also served by FR-45 (Code dialog), listed under F0001-US-2._

#### Serving F0002-US-1 — A visitor can sign in (F0002)

| ID    | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | User Story | Verified By  |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------ |
| FR-47 | **Sign-in page**<br>WHEN `/signin` is used, the system must sign the visitor in and send them on.<br>1. Any failure shows "Invalid email or password." and clears the password field.<br>2. Success updates the session state, so the avatar appears, then goes to `redirect`.<br>3. `?verified=1`, `?reset=1`, `?expired=1` and `?signedOut=1` each show their banner. `?email=` pre-fills the email.<br>4. The "Remember me" box sets `rememberMe`.<br>_EXAMPLE: `/signin?reset=1` shows the "password updated" banner above the form._ | F0002-US-1 | AC-81, AC-82 |

#### Serving F0002-US-3 — My session stays safe while I'm signed in (F0002)

| ID    | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | User Story             | Verified By                |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------- | -------------------------- |
| FR-50 | **Page guards**<br>WHEN a page is requested, the system must check the session first and send the user to the right page.<br>1. `/profile` signed out → `/signin?returnTo=%2Fprofile`, and back to `/profile` after sign-in.<br>2. Expired session → `/signin?expired=1&returnTo=…` with "Your session expired. Please sign in again."<br>3. `/signin`, `/signup`, `/forgot-password` signed in → `/`.<br>4. Backend down → `/service-unavailable` with status 503.<br>5. `/profile` shows the signed-in email; later features add their cards to it.<br>_EXAMPLE: A visitor opens `/profile` → sign-in → back on `/profile`._ | F0002-US-6, F0002-US-3 | AC-87, AC-88, AC-89, AC-90 |

#### Serving F0002-US-4 — The header shows I'm signed in (F0002)

_Also served by FR-41 (Session state in the browser), listed under F0000-US-2._

| ID    | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                     | User Story | Verified By  |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------ |
| FR-48 | **Avatar menu**<br>WHILE a user is signed in, the system must show their avatar with a menu.<br>1. Initials from the display name, or else the email's first letter.<br>2. The menu holds **Profile** and **Sign out**, opens by keyboard, closes on Esc, and returns focus to the avatar.<br>3. While the session is still loading, a neutral placeholder shows; **Sign in** never flashes.<br>_EXAMPLE: Display name "Alice Smith" → "AS"; no profile → "A"._ | F0002-US-4 | AC-83, AC-84 |

#### Serving F0002-US-5 — A user can sign out (F0002)

| ID    | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | User Story | Verified By  |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------ |
| FR-49 | **Sign out from the menu**<br>WHEN the user chooses **Sign out**, the system must end the session and leave no private data on screen.<br>1. Success → clear cached user data and replace the page with `/signin?signedOut=1`, so Back shows nothing private.<br>2. Failure → "Couldn't sign out, try again", and the user stays signed in.<br>3. Other tabs switch to signed out when they get focus (FR-41).<br>_EXAMPLE: Sign out on `/profile`, press Back → still on sign-in, no profile data._ | F0002-US-5 | AC-85, AC-86 |

#### Serving F0002-US-6 — Pages are only open to the right people (F0002)

_Also served by FR-50 (Page guards), listed under F0002-US-3._

#### Serving F0003-US-1 — A visitor can ask to reset a forgotten password (F0003)

| ID    | Requirement                                                                                                                                                                                                                                                                                                                                | User Story             | Verified By |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------- | ----------- |
| FR-51 | **Forgot-password request step**<br>WHEN an email is submitted on `/forgot-password`, the system must always show the same next screen.<br>1. "If an account exists for that email, we sent a 6-digit code."<br>2. **Resend** has the same 60-second countdown as FR-45.<br>_EXAMPLE: A real and an unknown email show identical screens._ | F0003-US-1, F0003-US-2 | AC-91       |

#### Serving F0003-US-2 — A visitor can ask for a new reset code (F0003)

_Also served by FR-51 (Forgot-password request step), listed under F0003-US-1._

#### Serving F0003-US-3 — A visitor can set a new password with the code (F0003)

| ID    | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                       | User Story | Verified By |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ----------- |
| FR-52 | **Reset step**<br>WHEN the code and a new password are submitted, the system must finish the reset or explain what to do.<br>1. Success → `/signin?reset=1`.<br>2. A wrong or expired code → "The code is wrong or has expired." with **Start again**, back to the email step.<br>3. A bad new password → field errors.<br>_EXAMPLE: A wrong code shows Start again, because the page can't tell whether the reset still exists._ | F0003-US-3 | AC-92       |

#### Serving F0004-US-1 — A user can change their password (F0004)

| ID    | Requirement                                                                                                                                                                                                                                                                                                                                                                  | User Story | Verified By |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ----------- |
| FR-53 | **Change password card**<br>WHEN the user submits the "Change password" card on `/profile`, the system must show the result in place.<br>1. Success → the toast "Password changed. Other devices were signed out.", and the form is reset.<br>2. `WRONG_PASSWORD` shows under "Current password".<br>_EXAMPLE: The other browser is sent to sign-in on its next navigation._ | F0004-US-1 | AC-93       |

#### Serving F0005-US-1 — A user can create a profile (F0005)

| ID    | Requirement                                                                                                                                                                                                                                                                                                                                                                                                            | User Story             | Verified By |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- | ----------- |
| FR-54 | **Profile card**<br>WHEN the user opens `/profile`, the system must show a create form if there is no profile, and their profile with an edit form otherwise.<br>1. Changes persist across reloads, and the avatar initials update at once.<br>2. A taken username shows under the field.<br>3. The bio is shown as plain text.<br>_EXAMPLE: A bio of `<script>alert(1)</script>` shows as text, and no dialog fires._ | F0005-US-1, F0005-US-2 | AC-94       |

#### Serving F0005-US-2 — A user can view and edit their profile (F0005)

_Also served by FR-54 (Profile card), listed under F0005-US-1._

#### Serving F0006-US-1 — A user can delete their account (F0006)

| ID    | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                    | User Story | Verified By |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- | ----------- |
| FR-55 | **Danger zone**<br>WHEN the user deletes their account in the "Danger zone" card, the system must make them confirm it twice.<br>1. They type their password and the word `DELETE`; the button is enabled only for exactly `DELETE`.<br>2. Success ends on `/`, signed out, with "Your account has been deleted."<br>3. A wrong password shows under the field.<br>_EXAMPLE: `delete` in lowercase keeps the button disabled._ | F0006-US-1 | AC-95       |

#### Serving F0007-US-1 — A user can see where they're signed in (F0007)

| ID    | Requirement                                                                                                                                                                                                                                                                                                                  | User Story | Verified By |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ----------- |
| FR-56 | **Devices card**<br>WHEN the user opens the "Your devices" card, the system must list their signed-in browsers in plain words.<br>1. Each row reads like "Chrome on Linux · 127.0.0.1 · active 3 min ago".<br>2. The current browser has a **This device** badge.<br>_EXAMPLE: 2 sessions → 2 rows, one marked This device._ | F0007-US-1 | AC-96       |

#### Serving F0007-US-2 — A user can sign out devices from the list (F0007)

| ID    | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | User Story | Verified By |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- | ----------- |
| FR-57 | **Device sign-out buttons**<br>WHEN the user signs out a device from the card, the system must update the list.<br>1. A row's **Sign out** removes that row; on this device's row it signs the user out.<br>2. "Sign out of all other devices" uses sign-out's `others` scope and shows "Signed out of N devices".<br>3. A 404 for a row that is already gone just refreshes the list.<br>_EXAMPLE: 3 sessions → "Sign out of all other devices" → "Signed out of 2 devices"._ | F0007-US-2 | AC-97       |

#### Serving all stories (cross-cutting)

| ID    | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | User Story  | Verified By    |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | -------------- |
| FR-58 | **Accessible and mobile-friendly**<br>WHILE any page or dialog is shown, the system must work by keyboard and screen reader and fit a small screen.<br>1. Labels are tied to inputs. Errors use `aria-invalid` and `aria-describedby`, and focus moves to the first error.<br>2. No serious accessibility violations on `/`, `/signin`, `/signup`, `/profile`.<br>3. Fits a 375 px wide screen with no horizontal scroll.<br>_EXAMPLE: Submitting an empty sign-in form moves focus to the email field._ | All stories | AC-107, AC-108 |

---

## 5. Acceptance Criteria

Each criterion proves one or more functional requirements (§4) with a **Given / When / Then** check. They are
split by layer and grouped by the story they serve, in story order; an AC that checks several stories sits once,
under its lowest-numbered story, with a pointer from the others. **Validated By (Layer)** names the layer and the
test from `testplan.md` (for example `signup.api U5` or `E2E E2`), or "Manual check". Every AC can be checked
once its story is built: none needs a later feature.

### 5.1 Backend ACs (API & Data)

#### Serving F0000-US-1 — The API says whether it's working (F0000)

| ID   | Requirement (FRs) | Given              | When                                                                      | Then                                                                                      | Validated By (Layer)                             |
| ---- | ----------------- | ------------------ | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------ |
| AC-1 | FR-1, FR-2        | The API is running | `GET /api/health` is called (a) with the database up, (b) with it stopped | (a) 200 `{ status: 'ok' }`. (b) 503 `SERVICE_UNAVAILABLE` as JSON; the API doesn't crash. | Backend: API test — session.api S0; Manual check |

#### Serving F0000-US-2 — The app knows I'm a visitor (F0000)

| ID   | Requirement (FRs) | Given                | When                             | Then                                                                                                          | Validated By (Layer)               |
| ---- | ----------------- | -------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| AC-2 | FR-3              | An anonymous browser | It calls `GET /api/auth/session` | 200 `{ authenticated: false, csrfToken }`. A `csrf_anon` cookie is set (HttpOnly). `Cache-Control: no-store`. | Backend: API test — session.api S1 |

#### Serving F0000-US-3 — Other websites can't act as me (F0000)

| ID   | Requirement (FRs) | Given              | When                                                                         | Then                                | Validated By (Layer)                   |
| ---- | ----------------- | ------------------ | ---------------------------------------------------------------------------- | ----------------------------------- | -------------------------------------- |
| AC-3 | FR-4              | Any browser        | It sends a POST with no `X-CSRF-Token`, or with a token from another browser | 403 `CSRF_FAILED`. Nothing changes. | Backend: API test — session.api S2, S3 |
| AC-4 | FR-5              | A valid CSRF token | The request carries `Origin: https://evil.example`                           | 403 `CSRF_FAILED`.                  | Backend: API test — session.api S4     |

#### Serving F0000-US-4 — My emails arrive even if the mail server hiccups (F0000)

| ID   | Requirement (FRs) | Given                      | When                                                          | Then                                                                                                                                                | Validated By (Layer)                            |
| ---- | ----------------- | -------------------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| AC-5 | FR-6              | The mail server is stopped | An email is queued (by hand, or by a sign-up)                 | The request that queued it still succeeds. The outbox row retries with a growing `next_attempt_at`. Once the mail server starts, the email is sent. | Manual check; Backend: API test — outbox.api M2 |
| AC-6 | FR-7              | A queued code email        | (a) It is sent. (b) Its code expired before it could be sent. | (a) The row is `sent` and its payload is `{}`. (b) It is not sent, and the row is `failed`.                                                         | Backend: API test — outbox.api M1, M3           |

#### Serving F0001-US-1 — A visitor can sign up (F0001)

| ID    | Requirement (FRs) | Given                                | When                                                                                                                    | Then                                                                                                                                                                                                                                                      | Validated By (Layer)                    |
| ----- | ----------------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| AC-7  | FR-8              | The sign-up form                     | It is sent with an invalid email, an 11-character password, or a 129-character password                                 | 400 `VALIDATION_ERROR` with `fields` naming each bad field. Nothing is saved.                                                                                                                                                                             | Backend: API test — signup.api U1       |
| AC-8  | FR-8              | A sign-up body                       | It contains an extra key such as `role: "admin"`                                                                        | 400. Nothing is saved.                                                                                                                                                                                                                                    | Backend: API test — signup.api U3       |
| AC-9  | FR-8              | Passwords that break a rule          | The password (a) has leading or trailing spaces, (b) is breached, (c) equals the email                                  | (a) Accepted, and stored with the spaces (sign-in later works only **with** them, U2). (b) 400 `fields.password` "This password has appeared in a data breach. Choose another." (c) 400 `fields.password` "Your password must not be your email address." | Backend: API test — signup.api U2, U4   |
| AC-10 | FR-9              | A new email and a valid password     | The visitor signs up                                                                                                    | 201 `{ message, next: 'verify-email' }`. The `signup_token` cookie is HttpOnly, `Path=/api/auth`, `Max-Age=1800`. The database holds only hashes. An outbox row `signup_otp` exists. No `users` row exists yet.                                           | Backend: API test — signup.api U5       |
| AC-11 | FR-10             | An email that already has an account | The visitor signs up with it                                                                                            | 409 `ACCOUNT_EXISTS`. No pending row is created.                                                                                                                                                                                                          | Backend: API test — signup.api U6       |
| AC-19 | FR-9              | A victim's pending sign-up           | (a) An attacker signs up with the victim's email in another browser. (b) The victim signs up again in the same browser. | (a) The victim can still verify with their own code. (b) The victim's old pending row is replaced, not duplicated.                                                                                                                                        | Backend: API test — signup.api U15, U16 |

#### Serving F0001-US-2 — A visitor can verify their email with a code (F0001)

| ID    | Requirement (FRs) | Given                                                                                     | When                                             | Then                                                                                                      | Validated By (Layer)                    |
| ----- | ----------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| AC-12 | FR-11             | A pending sign-up                                                                         | The visitor types a wrong code 4 times           | Each time: 400 `WRONG_CODE` with `attemptsLeft` 4, 3, 2, 1.                                               | Backend: API test — signup.api U7       |
| AC-13 | FR-11             | 4 wrong codes already                                                                     | The visitor types a 5th wrong code               | 400 `INVALID_OR_EXPIRED_CODE`. The cookie is cleared. The pending row is gone.                            | Backend: API test — signup.api U8       |
| AC-14 | FR-11             | The newest code is older than 10 minutes                                                  | The visitor types it                             | 400 `WRONG_CODE` (it counts as a wrong try).                                                              | Backend: API test — signup.api U9       |
| AC-15 | FR-11             | (a) A pending sign-up older than 30 minutes. (b) A second browser with no `signup_token`. | The code is typed                                | 400 `INVALID_OR_EXPIRED_CODE` "This sign up has expired. Please start again."                             | Backend: API test — signup.api U10, U11 |
| AC-16 | FR-12             | A pending sign-up                                                                         | The visitor types the right code                 | 200 `{ message, redirect: '/signin' }`. The cookie is cleared. A `users` row exists. **No `sid`** is set. | Backend: API test — signup.api U12      |
| AC-17 | FR-12             | Two browsers signed up with the same email                                                | Both verify                                      | One gets 200; the other gets 409 `ACCOUNT_EXISTS`.                                                        | Backend: API test — signup.api U13      |
| AC-18 | FR-12             | One browser                                                                               | It sends the right code twice at the same moment | One 200, one 400. Exactly 1 account exists.                                                               | Backend: API test — signup.api U14      |

#### Serving F0001-US-3 — A visitor can ask for a new code (F0001)

| ID    | Requirement (FRs) | Given                                                     | When                                        | Then                                                                                                      | Validated By (Layer)               |
| ----- | ----------------- | --------------------------------------------------------- | ------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| AC-20 | FR-13             | A code sent less than 60 seconds ago                      | The visitor asks to resend                  | 429 `RESEND_TOO_SOON` with `retryAfter` in seconds.                                                       | Backend: API test — signup.api U17 |
| AC-21 | FR-13             | A code sent more than 60 seconds ago                      | The visitor asks to resend                  | 200 "We sent a new code." The old code no longer works and the new one does. The attempts are reset to 0. | Backend: API test — signup.api U18 |
| AC-22 | FR-14             | 3 code emails already sent to this email in the last hour | A 4th is requested, by sign-up or by resend | 429 `RATE_LIMITED`.                                                                                       | Backend: API test — signup.api U19 |
| AC-23 | FR-13             | No pending sign-up for this cookie                        | The visitor asks to resend                  | 400 `INVALID_OR_EXPIRED_CODE`. The cookie is cleared.                                                     | Backend: API test — signup.api U20 |

#### Serving F0002-US-1 — A visitor can sign in (F0002)

| ID    | Requirement (FRs) | Given                                                                                                                                                    | When                              | Then                                                                                                                                            | Validated By (Layer)                  |
| ----- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| AC-24 | FR-15             | An unknown email, a wrong password, a locked account, a disabled account                                                                                 | Each tries to sign in             | All four get 401 `INVALID_CREDENTIALS` "Invalid email or password." with **identical bodies**.                                                  | Backend: API test — signin.api I1     |
| AC-25 | FR-15             | An unknown email and a real email with a wrong password                                                                                                  | Each is tried 5 times             | The median response times are within about 2× of each other.                                                                                    | Backend: API test — signin.api I2     |
| AC-26 | FR-16             | Correct credentials, no remember me                                                                                                                      | The visitor signs in              | 200 `{ user, csrfToken, redirect }`. `sid` is HttpOnly, Secure, SameSite=Lax, Path=/, with **no Max-Age**. The session ID is never in the body. | Backend: API test — signin.api I6     |
| AC-27 | FR-16             | Correct credentials with `rememberMe: true`                                                                                                              | The visitor signs in              | `sid` has a `Max-Age` of about 30 days. `expires_at` is about now + 30 days.                                                                    | Backend: API test — signin.api I7     |
| AC-28 | FR-17             | A `returnTo` of `//evil.com`, `/\evil.com`, `https://evil.com`, `javascript:alert(1)`, `/%2F%2Fevil.com` (`%2F` is an encoded `/`), `/\t/evil.com`; and of `/profile?tab=security` | The visitor signs in              | `redirect` is `/` for every unsafe value. `/profile?tab=security` is kept.                                                                      | Backend: API test — signin.api I8, I9 |
| AC-29 | FR-18             | A user signed in on 10 browsers                                                                                                                          | They sign in on an 11th           | Exactly 10 sessions remain. The oldest is gone.                                                                                                 | Backend: API test — signin.api I11    |
| AC-30 | FR-3              | A signed-in user (no profile yet)                                                                                                                        | They call `GET /api/auth/session` | 200 `{ authenticated: true, user: { id, email, displayName: null }, csrfToken }`. `Cache-Control: no-store`.                                    | Backend: API test — session.api S8    |

#### Serving F0002-US-2 — My account resists password guessing (F0002)

| ID    | Requirement (FRs) | Given             | When                                                                                   | Then                                                                                                              | Validated By (Layer)                  |
| ----- | ----------------- | ----------------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| AC-31 | FR-19             | An active account | It gets 5 wrong passwords, then the right one                                          | The right one is still refused with 401. `locked_until` is set. `lock_count` is 1.                                | Backend: API test — signin.api I3     |
| AC-32 | FR-19             | A locked account  | (a) The lock expires, then the right password is used. (b) It is locked a second time. | (a) 200, and the counters are reset. (b) The second lock is longer than the first (1, 2, 4… minutes, at most 60). | Backend: API test — signin.api I4, I5 |

#### Serving F0002-US-3 — My session stays safe while I'm signed in (F0002)

| ID    | Requirement (FRs) | Given                                             | When                                                        | Then                                                                                                         | Validated By (Layer)                    |
| ----- | ----------------- | ------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | --------------------------------------- |
| AC-33 | FR-20             | A browser that is already signed in               | (a) It signs in again. (b) The old `sid` value is replayed. | (a) The old row is deleted and a new one created. (b) It is treated as anonymous, and the cookie is cleared. | Backend: API test — signin.api I10, I12 |
| AC-34 | FR-21             | A session past its absolute end, or idle too long | It calls `GET /api/auth/session`                            | Anonymous. The row is deleted.                                                                               | Backend: API test — signin.api I13, I14 |
| AC-35 | FR-22             | A signed-in user                                  | Their account is disabled, then they make a request         | The request is anonymous. **All** of that user's sessions are deleted.                                       | Backend: API test — signin.api I15      |
| AC-36 | FR-23             | A signed-in user                                  | They make 2 requests within a minute                        | `last_seen_at` is updated only once.                                                                         | Backend: API test — signin.api I16      |
| AC-37 | FR-4, FR-20       | A CSRF token from before sign-in                  | It is used after sign-in                                    | 403 `CSRF_FAILED` (the secret is new).                                                                       | Backend: API test — session.api S5      |

#### Serving F0002-US-5 — A user can sign out (F0002)

| ID    | Requirement (FRs) | Given                                                                          | When                                                                   | Then                                                                                                                  | Validated By (Layer)                             |
| ----- | ----------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| AC-38 | FR-24             | A signed-in browser                                                            | It signs out with `scope: 'this'`                                      | 200 "You are signed out." The row is gone. The cookie is cleared with matching attributes.                            | Backend: API test — signout.api O1               |
| AC-39 | FR-24             | A user signed in on 2 browsers                                                 | One signs out with `scope: 'others'`                                   | 200 "Signed out of your other devices." with `revokedCount: 1`. This browser stays signed in. The other is anonymous. | Backend: API test — signout.api O2               |
| AC-40 | FR-24             | A user signed in on several browsers                                           | One signs out with `scope: 'all'`                                      | Every row of that user is gone.                                                                                       | Backend: API test — signout.api O3               |
| AC-41 | FR-25             | No session and no CSRF header                                                  | Sign out is called                                                     | 200 "Already signed out."                                                                                             | Backend: API test — signout.api O4               |
| AC-42 | FR-25             | A valid session                                                                | Sign out is called without a CSRF token                                | 403. The session is untouched.                                                                                        | Backend: API test — signout.api O5               |
| AC-43 | FR-25             | —                                                                              | Sign out is sent with `scope: "everything"`, or as `GET`               | 400 `fields.scope` for the bad scope. 404 for `GET` (POST only).                                                      | Backend: API test — signout.api O6, O7           |
| AC-44 | FR-24, FR-25      | A copy of the `sid` cookie in a second browser; separately, a stopped database | (a) The user signs out. (b) Sign out is called with the database down. | (a) The copy is anonymous. (b) 503, and the cookie is **not** cleared.                                                | Backend: API test — signout.api O8; Manual check |

#### Serving F0003-US-1 — A visitor can ask to reset a forgotten password (F0003)

| ID    | Requirement (FRs) | Given                                              | When                            | Then                                                                                                                                                   | Validated By (Layer)                          |
| ----- | ----------------- | -------------------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------- |
| AC-45 | FR-26             | A real email, an unknown email, a disabled account | Each requests a reset           | All get an identical 202 body and identical `reset_token` attributes. Only the real one gets an email. The others get a decoy row with `user_id` NULL. | Backend: API test — password-reset.api R1, R2 |
| AC-52 | FR-26             | Two reset requests for one user from 2 browsers    | The older browser uses its code | 400. Only the newest request works.                                                                                                                    | Backend: API test — password-reset.api R11    |

#### Serving F0003-US-2 — A visitor can ask for a new reset code (F0003)

| ID    | Requirement (FRs) | Given                           | When                                                       | Then                                                                       | Validated By (Layer)                      |
| ----- | ----------------- | ------------------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------- | ----------------------------------------- |
| AC-46 | FR-27             | A reset request (real or decoy) | (a) Resend within 60 s. (b) A 4th code for the same reset. | (a) 429 `RESEND_TOO_SOON` for both real and decoy. (b) 429 `RATE_LIMITED`. | Backend: API test — password-reset.api R3 |

#### Serving F0003-US-3 — A visitor can set a new password with the code (F0003)

| ID    | Requirement (FRs) | Given                                                                                            | When                                                           | Then                                                                                                                                                                                | Validated By (Layer)                                |
| ----- | ----------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| AC-47 | FR-28             | A real reset and a decoy reset                                                                   | A wrong code is sent to each; then 5 wrong codes to one        | Identical 400 `INVALID_OR_EXPIRED_CODE` "The code is wrong or has expired.", never with `attemptsLeft`. After 5, the row is deleted.                                                | Backend: API test — password-reset.api R4, R5       |
| AC-48 | FR-8, FR-29       | A reset with the right code                                                                      | The new password is too short, breached, or equal to the email | 400 with a field error. The attempt counter is **unchanged**.                                                                                                                       | Backend: API test — password-reset.api R6, R9       |
| AC-49 | FR-29             | A user signed in on 2 browsers, with a reset                                                     | The right code and a valid password are sent                   | 200 `{ message, redirect: '/signin' }`. The password is changed. **All** sessions are gone. The lock counters are reset. A `password_changed` email is queued. **No `sid`** is set. | Backend: API test — password-reset.api R7           |
| AC-50 | FR-28             | (a) A code already used. (b) An expired code or reset. (c) An account deleted after the request. | The code is sent                                               | 400 `INVALID_OR_EXPIRED_CODE`.                                                                                                                                                      | Backend: API test — password-reset.api R8, R12, R13 |
| AC-51 | FR-29             | A locked-out user                                                                                | They reset their password                                      | The lock is cleared, and they can sign in with the new password.                                                                                                                    | Backend: API test — password-reset.api R10          |

#### Serving F0004-US-1 — A user can change their password (F0004)

| ID    | Requirement (FRs) | Given                                                | When                                           | Then                                                                                                                                                                                   | Validated By (Layer)                       |
| ----- | ----------------- | ---------------------------------------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| AC-53 | FR-30             | An anonymous browser                                 | It calls `POST /api/account/password`          | 401 `UNAUTHENTICATED`.                                                                                                                                                                 | Backend: API test — change-password.api C1 |
| AC-54 | FR-31             | A signed-in user                                     | They send a wrong current password             | 401 `WRONG_PASSWORD` "Your current password is incorrect." They are **still signed in**.                                                                                               | Backend: API test — change-password.api C2 |
| AC-55 | FR-8, FR-32       | A signed-in user                                     | The new password equals the current one        | 400 `fields.newPassword` "Choose a password you are not using now."                                                                                                                    | Backend: API test — change-password.api C3 |
| AC-56 | FR-32             | A user signed in on 2 browsers, one with remember me | They change the password correctly             | 200 with a new `csrfToken` and a new `sid`. The old `sid` is anonymous. The other browser is anonymous. `expires_at` and `remember_me` are kept. A `password_changed` email is queued. | Backend: API test — change-password.api C4 |
| AC-57 | FR-32             | One session                                          | 2 password changes are sent at the same moment | One gets 200, the other 401.                                                                                                                                                           | Backend: API test — change-password.api C5 |
| AC-58 | FR-31             | A signed-in user                                     | They send 5 wrong current passwords            | The 5th gets 401 `UNAUTHENTICATED` "Too many wrong attempts. You've been signed out." Every session is gone.                                                                           | Backend: API test — change-password.api C6 |

#### Serving F0005-US-1 — A user can create a profile (F0005)

| ID    | Requirement (FRs) | Given                                                                                   | When                                       | Then                                                                        | Validated By (Layer)                   |
| ----- | ----------------- | --------------------------------------------------------------------------------------- | ------------------------------------------ | --------------------------------------------------------------------------- | -------------------------------------- |
| AC-59 | FR-33             | A user with no profile                                                                  | They call `GET /api/profile`               | 200 `{ profile: null }`.                                                    | Backend: API test — profile.api P1     |
| AC-60 | FR-33             | A messy input: `"  Alice   Smith "`, `"Alice_01"`, a bio of only spaces                 | They create a profile                      | 201. Display name `"Alice Smith"`, username `"alice_01"`, bio `null`.       | Backend: API test — profile.api P2     |
| AC-61 | FR-34             | A user who already has a profile                                                        | They create another                        | 409 `PROFILE_EXISTS`.                                                       | Backend: API test — profile.api P3     |
| AC-62 | FR-34             | Another user owns `alice_01`                                                            | This user creates or edits with `ALICE_01` | 409 `USERNAME_TAKEN` "That username is taken."                              | Backend: API test — profile.api P4     |
| AC-63 | FR-33             | Usernames `admin`, `ab`, `has space`, `émile`; a display name with invisible characters | They are sent                              | 400 with a field error.                                                     | Backend: API test — profile.api P5     |
| AC-66 | FR-33             | A bio of `<script>alert(1)</script>`                                                    | It is saved, then the session is read      | Stored exactly as text. `GET /api/auth/session` shows the new display name. | Backend: API test — profile.api P8, P9 |

#### Serving F0005-US-2 — A user can view and edit their profile (F0005)

_Also served by AC-59, listed under F0005-US-1._

_Also served by AC-62, listed under F0005-US-1._

_Also served by AC-66, listed under F0005-US-1._

| ID    | Requirement (FRs) | Given            | When                                                 | Then                     | Validated By (Layer)               |
| ----- | ----------------- | ---------------- | ---------------------------------------------------- | ------------------------ | ---------------------------------- |
| AC-64 | FR-35             | A profile exists | PATCH is sent with `{}`, an unknown key, or `userId` | 400. Nothing changes.    | Backend: API test — profile.api P6 |
| AC-65 | FR-35             | No profile       | PATCH is sent                                        | 404 `PROFILE_NOT_FOUND`. | Backend: API test — profile.api P7 |

#### Serving F0006-US-1 — A user can delete their account (F0006)

| ID    | Requirement (FRs) | Given                                         | When                                | Then                                                                                                                         | Validated By (Layer)                      |
| ----- | ----------------- | --------------------------------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| AC-67 | FR-31             | A signed-in user                              | They delete with a wrong password   | 401 `WRONG_PASSWORD`. `failed_attempts` goes up by 1. The 5th wrong one signs them out everywhere, as in AC-58.              | Backend: API test — delete-account.api D1 |
| AC-68 | FR-36             | A user with a profile, 2 sessions and a reset | They delete with the right password | 200 `{ message, redirect: '/' }`. The user, profile, sessions and resets are gone. An `account_deleted` email is still sent. | Backend: API test — delete-account.api D2 |
| AC-69 | FR-36             | A deleted account                             | The same email signs up again       | It works.                                                                                                                    | Backend: API test — delete-account.api D3 |

#### Serving F0007-US-1 — A user can see where they're signed in (F0007)

| ID    | Requirement (FRs) | Given                          | When                                  | Then                                                                                                                    | Validated By (Layer)               |
| ----- | ----------------- | ------------------------------ | ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| AC-70 | FR-37             | A user signed in on 2 browsers | They call `GET /api/account/sessions` | 200 `{ sessions: [{ id, ip, userAgent, rememberMe, createdAt, lastSeenAt, current }] }`. Exactly 1 has `current: true`. | Backend: API test — devices.api V1 |

#### Serving F0007-US-2 — A user can sign out devices from the list (F0007)

| ID    | Requirement (FRs) | Given                                                | When                           | Then                                                                                        | Validated By (Layer)               |
| ----- | ----------------- | ---------------------------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------- | ---------------------------------- |
| AC-71 | FR-38             | 2 sessions                                           | The user deletes the other one | 200 `{ message, signedOutHere: false }`. That browser is anonymous.                         | Backend: API test — devices.api V2 |
| AC-72 | FR-38             | Another user's session ID, a random UUID, a non-UUID | Each is deleted                | 404 `SESSION_NOT_FOUND` for both UUIDs, identical, revealing nothing. 400 for the non-UUID. | Backend: API test — devices.api V3 |
| AC-73 | FR-38             | The current session's ID                             | The user deletes it            | 200 `{ signedOutHere: true }`. The `sid` cookie is cleared.                                 | Backend: API test — devices.api V4 |

### 5.2 Frontend ACs (UI & User Interactions)

#### Serving F0000-US-5 — I see a clear header and footer (F0000)

| ID    | Requirement (FRs) | Given                | When          | Then                                                                                           | Validated By (Layer)    |
| ----- | ----------------- | -------------------- | ------------- | ---------------------------------------------------------------------------------------------- | ----------------------- |
| AC-74 | FR-42             | An anonymous visitor | They open `/` | Logo on the left. **Sign in** and **Register** on the right. No avatar. The footer is visible. | Frontend: E2E test — E1 |

#### Serving F0000-US-6 — Errors are clear, never broken pages (F0000)

| ID    | Requirement (FRs) | Given               | When                                                            | Then                                                                                                                                       | Validated By (Layer)                   |
| ----- | ----------------- | ------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------- |
| AC-75 | FR-43             | The backend is down | (a) A page calls the API. (b) `/service-unavailable` is opened. | (a) A friendly "Something went wrong on our side…" message, not a crash. (b) The page explains the problem and has a **Try again** button. | Frontend: E2E test — E15; Manual check |
| AC-76 | FR-43             | Anyone              | They open an unknown URL                                        | The not-found page, with a link home.                                                                                                      | Frontend: E2E test — E18               |

#### Serving F0001-US-1 — A visitor can sign up (F0001)

| ID    | Requirement (FRs) | Given                  | When                                                                                           | Then                                                                                                                                                                                                                                                    | Validated By (Layer)    |
| ----- | ----------------- | ---------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| AC-77 | FR-44, FR-45      | A visitor on `/signup` | They submit a valid form and type the code from Mailpit                                        | The code dialog opens. After the right code they are sent to `/signin?verified=1`. (The banner there is AC-81.)                                                                                                                                         | Frontend: E2E test — E2 |
| AC-78 | FR-44             | The sign-up form       | (a) The passwords don't match. (b) 409. (c) 429. (d) Cookies are blocked. (e) It is submitted. | (a) An error under the confirmation, nothing sent. (b) The message plus a "Sign in instead" link to `/signin?email=…`. (c) "Try again in N minutes" from `retryAfter`. (d) A clear message before submitting. (e) The button is disabled while waiting. | Manual check            |

#### Serving F0001-US-2 — A visitor can verify their email with a code (F0001)

_Also served by AC-77, listed under F0001-US-1._

| ID    | Requirement (FRs) | Given                   | When                                                               | Then                                                                                                                                                                                                                                          | Validated By (Layer)    |
| ----- | ----------------- | ----------------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| AC-79 | FR-45             | The code dialog is open | (a) A wrong code. (b) Resend. (c) "Wrong email? Go back". (d) Esc. | (a) "Wrong code. N attempts left.", and the input is cleared and focused. (b) Disabled with a 60 s countdown, then enabled; success shows "We sent a new code." (c) Closes and focuses the email field. (d) Asks "Leave verification?" first. | Frontend: E2E test — E3 |
| AC-80 | FR-46             | The code dialog is open | The page is refreshed                                              | "Continue verifying alice@…" appears, and reopens the dialog.                                                                                                                                                                                 | Frontend: E2E test — E4 |

#### Serving F0001-US-3 — A visitor can ask for a new code (F0001)

_Also served by AC-79, listed under F0001-US-2._

#### Serving F0002-US-1 — A visitor can sign in (F0002)

| ID    | Requirement (FRs) | Given                       | When                                                                                                                                                                                | Then                                                                                                                                                                                                         | Validated By (Layer)                  |
| ----- | ----------------- | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------- |
| AC-81 | FR-47             | `/signin`                   | (a) The credentials are wrong. (b) They are right. (c) The page opens with `?verified=1`, `?reset=1`, `?expired=1` or `?signedOut=1`. (d) It opens with `?email=alice@example.com`. | (a) One message, "Invalid email or password.", and the password field is cleared. (b) The avatar appears, and the page goes to `redirect`. (c) The matching banner shows. (d) The email field is pre-filled. | Frontend: E2E test — E5; Manual check |
| AC-82 | FR-47             | Sign-in without remember me | The `sid` cookie is inspected in DevTools                                                                                                                                           | Its expiry is "Session".                                                                                                                                                                                     | Manual check                          |

#### Serving F0002-US-3 — My session stays safe while I'm signed in (F0002)

| ID    | Requirement (FRs) | Given                                      | When                 | Then                                                                                                    | Validated By (Layer)     |
| ----- | ----------------- | ------------------------------------------ | -------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------ |
| AC-89 | FR-50             | A user on `/profile` whose session expired | They reload the page | They land on `/signin?expired=1&returnTo=%2Fprofile` with "Your session expired. Please sign in again." | Frontend: E2E test — E13 |

#### Serving F0002-US-4 — The header shows I'm signed in (F0002)

| ID    | Requirement (FRs) | Given                              | When                | Then                                                                                                                                                                                                | Validated By (Layer)    |
| ----- | ----------------- | ---------------------------------- | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| AC-83 | FR-41, FR-48      | A signed-in user on a slow network | They reload a page  | A neutral placeholder circle shows until the session is known. **Sign in** never flashes.                                                                                                           | Manual check            |
| AC-84 | FR-48             | A signed-in user                   | They use the avatar | The initials come from the display name, or from the email's first letter. The menu opens by keyboard, Esc closes it, and focus returns to the avatar. The menu holds **Profile** and **Sign out**. | Frontend: E2E test — E5 |

#### Serving F0002-US-5 — A user can sign out (F0002)

| ID    | Requirement (FRs) | Given                          | When                                             | Then                                                                                                                                                                      | Validated By (Layer)     |
| ----- | ----------------- | ------------------------------ | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| AC-85 | FR-49             | A signed-in user on `/profile` | They sign out, then press Back                   | They land on `/signin?signedOut=1`. Back shows no private data. The header is anonymous. If sign-out fails, "Couldn't sign out, try again" shows and they stay signed in. | Frontend: E2E test — E8  |
| AC-86 | FR-41, FR-49      | 2 tabs, signed in              | Sign out happens in tab A, then tab B gets focus | Tab B's header switches to Sign in / Register.                                                                                                                            | Frontend: E2E test — E14 |

#### Serving F0002-US-6 — Pages are only open to the right people (F0002)

_Also served by AC-89, listed under F0002-US-3._

| ID    | Requirement (FRs) | Given                | When                                                 | Then                                                                                                            | Validated By (Layer)    |
| ----- | ----------------- | -------------------- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ----------------------- |
| AC-87 | FR-50             | An anonymous visitor | They open `/profile`                                 | They land on `/signin?returnTo=%2Fprofile`. After sign-in they are back on `/profile`, which shows their email. | Frontend: E2E test — E6 |
| AC-88 | FR-50             | A signed-in user     | They open `/signin`, `/signup` or `/forgot-password` | They are sent to `/`.                                                                                           | Frontend: E2E test — E7 |
| AC-90 | FR-50             | The backend is down  | `/profile` is opened                                 | The `/service-unavailable` page, with status 503.                                                               | Manual check            |

#### Serving F0003-US-1 — A visitor can ask to reset a forgotten password (F0003)

| ID    | Requirement (FRs) | Given              | When                                              | Then                                                                                                                              | Validated By (Layer)     |
| ----- | ----------------- | ------------------ | ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| AC-91 | FR-51             | `/forgot-password` | A real email, then an unknown email, is submitted | Both show the same screen: "If an account exists for that email, we sent a 6-digit code." Only the real one gets a Mailpit email. | Frontend: E2E test — E11 |

#### Serving F0003-US-3 — A visitor can set a new password with the code (F0003)

| ID    | Requirement (FRs) | Given         | When                                                                             | Then                                                                                                                                                                                                                                                     | Validated By (Layer)     |
| ----- | ----------------- | ------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| AC-92 | FR-52             | The code step | (a) The right code and a new password. (b) A wrong code. (c) A bad new password. | (a) `/signin?reset=1`, and sign-in works with the new password. (b) "The code is wrong or has expired.", with a **Start again** button that returns to the email step (the page can't tell whether the reset still exists, by design). (c) Field errors. | Frontend: E2E test — E11 |

#### Serving F0004-US-1 — A user can change their password (F0004)

| ID    | Requirement (FRs) | Given                | When                                                                     | Then                                                                                                                                                                                                 | Validated By (Layer)     |
| ----- | ----------------- | -------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| AC-93 | FR-53             | 2 browsers signed in | The password is changed in one, on the `/profile` "Change password" card | The toast "Password changed. Other devices were signed out." shows. The form is reset. The other browser is sent to sign-in on its next navigation. `WRONG_PASSWORD` shows under "Current password". | Frontend: E2E test — E10 |

#### Serving F0005-US-1 — A user can create a profile (F0005)

| ID    | Requirement (FRs) | Given                      | When                                  | Then                                                                                                                                                  | Validated By (Layer)    |
| ----- | ----------------- | -------------------------- | ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| AC-94 | FR-54             | `/profile` with no profile | The user creates, edits, then reloads | The data persists. The initials update. A taken username shows under the field. A `<script>alert(1)</script>` bio shows as text, and no dialog fires. | Frontend: E2E test — E9 |

#### Serving F0005-US-2 — A user can view and edit their profile (F0005)

_Also served by AC-94, listed under F0005-US-1._

#### Serving F0006-US-1 — A user can delete their account (F0006)

| ID    | Requirement (FRs) | Given                | When                                       | Then                                                                                                                                                            | Validated By (Layer)     |
| ----- | ----------------- | -------------------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| AC-95 | FR-55             | The Danger zone card | The user types their password and `DELETE` | The button is enabled only for exactly `DELETE`. Success ends on `/`, signed out, with "Your account has been deleted." A wrong password shows under the field. | Frontend: E2E test — E12 |

#### Serving F0007-US-1 — A user can see where they're signed in (F0007)

| ID    | Requirement (FRs) | Given      | When                              | Then                                                                                                      | Validated By (Layer)     |
| ----- | ----------------- | ---------- | --------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------ |
| AC-96 | FR-56             | 2 sessions | The "Your devices" card is opened | Rows read like "Chrome on Linux · 127.0.0.1 · active 3 min ago". Exactly one has a **This device** badge. | Frontend: E2E test — E19 |

#### Serving F0007-US-2 — A user can sign out devices from the list (F0007)

| ID    | Requirement (FRs) | Given      | When                                                                                                                                 | Then                                                                                                                                                | Validated By (Layer)     |
| ----- | ----------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| AC-97 | FR-57             | 3 sessions | (a) Another row's **Sign out**. (b) "Sign out of all other devices". (c) This device's **Sign out**. (d) A row that is already gone. | (a) The row disappears. (b) "Signed out of N devices", and only this device is left. (c) The user is signed out. (d) A 404 just refreshes the list. | Frontend: E2E test — E19 |

### 5.3 Cross-Cutting ACs (Security, Errors, Quality)

These are not grouped by story: every row applies to every endpoint and every story, from the feature that
first adds the thing it checks.

| ID     | Requirement (FRs) | Given                                                            | When                                                                         | Then                                                                                                                                                                                                                      | Validated By (Layer)                                                            |
| ------ | ----------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| AC-98  | FR-30             | Any route that needs a user (`/api/profile`, `/api/account/...`) | It is called with no valid session                                           | 401 `UNAUTHENTICATED`. Nothing is saved.                                                                                                                                                                                  | Backend: API test — profile.api P10; Backend: API test — change-password.api C1 |
| AC-99  | FR-30             | User A and user B                                                | A tries to read or change B's data by any body, URL or header value          | Impossible. The user ID always comes from the session, never from the request.                                                                                                                                            | Backend: API test — profile.api P6; Backend: API test — devices.api V3          |
| AC-100 | FR-2              | Any endpoint                                                     | It gets unknown keys, malformed JSON, a body over 10 kB, or an unknown route | 400 `VALIDATION_ERROR` / 400 `INVALID_JSON` / 413 `PAYLOAD_TOO_LARGE` / 404 `NOT_FOUND`, always as JSON. Never a 500.                                                                                                     | Backend: API test — session.api S6, S7                                          |
| AC-101 | FR-2              | Any error                                                        | It is returned                                                               | The shape is `{ error: { code, message, fields?, attemptsLeft?, retryAfter? } }`, and the frontend reacts to `code`, never to the message.                                                                                | Backend: API test — every API test                                              |
| AC-102 | FR-2              | The database is stopped                                          | Any endpoint is called                                                       | 503 `SERVICE_UNAVAILABLE` as JSON. The API keeps running.                                                                                                                                                                 | Manual check                                                                    |
| AC-103 | FR-39             | The limits in §6.5                                               | A limit is exceeded                                                          | 429 `RATE_LIMITED` with a `Retry-After` header and `retryAfter` in the body.                                                                                                                                              | Backend: API test — rate-limits L1 to L4                                        |
| AC-104 | FR-16, FR-40      | Any cookie the API sets                                          | It is inspected                                                              | HttpOnly, Secure (localhost is allowed), SameSite=Lax, and the Path from §6.7. Clearing a cookie uses the same attributes.                                                                                                | Backend: API test — signin.api I6; Backend: API test — signout.api O1           |
| AC-105 | FR-3, FR-40       | Any auth, account or profile response                            | It is inspected                                                              | `Cache-Control: no-store`.                                                                                                                                                                                                | Backend: API test — session.api S1, S8                                          |
| AC-106 | FR-40             | The database and the logs                                        | They are inspected                                                           | Passwords are stored only as argon2id hashes. Session IDs, codes and tokens are stored only as hashes. No log line prints a password, code, token, cookie or body. `sessionStorage` holds only the pending sign-up email. | Backend: API test — signup.api U5; Manual check                                 |
| AC-107 | FR-58             | `/`, `/signin`, `/signup`, `/profile`                            | An accessibility scan runs; and the forms are used by keyboard only          | No serious violations. Labels are tied to inputs, errors use `aria-invalid` and `aria-describedby`, and focus moves to the first error.                                                                                   | Frontend: E2E test — E16                                                        |
| AC-108 | FR-58             | A 375 px wide screen                                             | Every page and dialog is opened                                              | It fits, with no horizontal scroll.                                                                                                                                                                                       | Frontend: E2E test — E17                                                        |

---

## 6. Detailed Summary

### 6.1 Traceability at a glance

| Feature               | Stories                  | Backend FRs                  | Frontend FRs          | Backend ACs                     | Frontend ACs   | Endpoints                                                                      | Page                                           |
| --------------------- | ------------------------ | ---------------------------- | --------------------- | ------------------------------- | -------------- | ------------------------------------------------------------------------------ | ---------------------------------------------- |
| F0000 Foundations     | F0000-US-1 to F0000-US-6 | FR-1 to FR-7                 | FR-41 to FR-43        | AC-1 to AC-6                    | AC-74 to AC-76 | `GET /api/health`, `GET /api/auth/session`                                     | layout, `/`, not-found, `/service-unavailable` |
| F0001 Sign up         | F0001-US-1 to F0001-US-3 | FR-8 to FR-14                | FR-44 to FR-46        | AC-7 to AC-23                   | AC-77 to AC-80 | `POST /api/auth/signup`, `/verify-email`, `/resend-otp`                        | `/signup`                                      |
| F0002 Sign in / out   | F0002-US-1 to F0002-US-6 | FR-15 to FR-25               | FR-47 to FR-50        | AC-24 to AC-44                  | AC-81 to AC-90 | `POST /api/auth/signin`, `/signout`                                            | `/signin`, avatar menu, `/profile` (shell)     |
| F0003 Reset           | F0003-US-1 to F0003-US-3 | FR-26 to FR-29               | FR-51, FR-52          | AC-45 to AC-52                  | AC-91, AC-92   | `POST /api/auth/forgot-password`, `/forgot-password/resend`, `/reset-password` | `/forgot-password`                             |
| F0004 Change password | F0004-US-1               | FR-30 to FR-32               | FR-53                 | AC-53 to AC-58                  | AC-93          | `POST /api/account/password`                                                   | `/profile` card                                |
| F0005 Profile         | F0005-US-1, F0005-US-2   | FR-33 to FR-35               | FR-54                 | AC-59 to AC-66                  | AC-94          | `GET` / `POST` / `PATCH /api/profile`                                          | `/profile` card                                |
| F0006 Delete account  | F0006-US-1               | FR-36                        | FR-55                 | AC-67 to AC-69                  | AC-95          | `DELETE /api/account`                                                          | `/profile` card                                |
| F0007 Devices         | F0007-US-1, F0007-US-2   | FR-37, FR-38                 | FR-56, FR-57          | AC-70 to AC-73                  | AC-96, AC-97   | `GET /api/account/sessions`, `DELETE /api/account/sessions/:id`                | `/profile` card                                |
| All                   | All                      | FR-39, FR-40 (cross-cutting) | FR-58 (cross-cutting) | AC-98 to AC-108 (cross-cutting) |                |                                                                                |                                                |

### 6.2 Endpoints

| Method + path                           | Auth | CSRF                  | Body                                          | Success                                            |
| --------------------------------------- | ---- | --------------------- | --------------------------------------------- | -------------------------------------------------- |
| `GET /api/health`                       | —    | —                     | —                                             | 200 `{ status: 'ok' }`                             |
| `GET /api/auth/session`                 | —    | —                     | —                                             | 200 `{ authenticated, user?, csrfToken }`          |
| `POST /api/auth/signup`                 | —    | ✓                     | `{ email, password }`                         | 201 + `signup_token`                               |
| `POST /api/auth/verify-email`           | —    | ✓                     | `{ code }`                                    | 200 `{ message, redirect: '/signin' }`             |
| `POST /api/auth/resend-otp`             | —    | ✓                     | `{}`                                          | 200 `{ message }`                                  |
| `POST /api/auth/signin`                 | —    | ✓                     | `{ email, password, rememberMe?, returnTo? }` | 200 `{ user, csrfToken, redirect }` + `sid`        |
| `POST /api/auth/signout`                | —    | ✓ (only if signed in) | `{ scope?: 'this' \| 'others' \| 'all' }`     | 200 `{ message, revokedCount? }`                   |
| `POST /api/auth/forgot-password`        | —    | ✓                     | `{ email }`                                   | always 202 + `reset_token`                         |
| `POST /api/auth/forgot-password/resend` | —    | ✓                     | `{}`                                          | 200                                                |
| `POST /api/auth/reset-password`         | —    | ✓                     | `{ code, newPassword }`                       | 200 `{ message, redirect: '/signin' }`             |
| `POST /api/account/password`            | ✓    | ✓                     | `{ currentPassword, newPassword }`            | 200 `{ message, csrfToken, redirect }` + new `sid` |
| `GET /api/profile`                      | ✓    | —                     | —                                             | 200 `{ profile }` (`null` if none)                 |
| `POST /api/profile`                     | ✓    | ✓                     | `{ displayName, username, bio? }`             | 201 `{ profile }`                                  |
| `PATCH /api/profile`                    | ✓    | ✓                     | at least 1 of the 3 fields                    | 200 `{ profile }`                                  |
| `DELETE /api/account`                   | ✓    | ✓                     | `{ password }`                                | 200 `{ message, redirect: '/' }`                   |
| `GET /api/account/sessions`             | ✓    | —                     | —                                             | 200 `{ sessions: [...] }`                          |
| `DELETE /api/account/sessions/:id`      | ✓    | ✓                     | —                                             | 200 `{ message, signedOutHere }`                   |

Every request body is strict: an unknown key gives 400. There is deliberately **no** `GET` sign-out.

### 6.3 Pages

| URL                    | Who can open it | What it shows                                                       |
| ---------------------- | --------------- | ------------------------------------------------------------------- |
| `/`                    | everyone        | Home. Header: logo; Sign in + Register, or the avatar menu. Footer. |
| `/signup`              | anonymous only  | Sign-up form → code dialog                                          |
| `/signin`              | anonymous only  | Sign-in form, remember me, "Forgot password?", banners              |
| `/forgot-password`     | anonymous only  | Email step → code + new password step                               |
| `/profile`             | signed in only  | 4 cards: Profile, Change password, Your devices, Danger zone        |
| `/service-unavailable` | everyone        | Backend down, with a "Try again" button                             |
| anything else          | everyone        | Not found                                                           |

Anonymous-only pages send a signed-in user to `/`. Signed-in-only pages send a visitor to
`/signin?returnTo=…`.

### 6.4 Fixed numbers

| Rule                 | Value                                                                                                                                                                |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Password length      | 12–128 characters, never trimmed                                                                                                                                     |
| Email                | trimmed, lowercased, at most 254 characters                                                                                                                          |
| Session life         | 12 h (30 days with remember me)                                                                                                                                      |
| Session idle limit   | 1 h (7 days with remember me)                                                                                                                                        |
| "Last seen" update   | at most once a minute                                                                                                                                                |
| Sessions per user    | 10; the oldest is deleted                                                                                                                                            |
| Pending sign-up life | 30 min                                                                                                                                                               |
| Code life            | 10 min, 6 digits, single use, only the newest counts                                                                                                                 |
| Wrong codes allowed  | 5, then start again                                                                                                                                                  |
| Resend cooldown      | 60 s                                                                                                                                                                 |
| Sign-up code emails  | at most 3 per hour per email                                                                                                                                         |
| Reset request life   | 30 min; at most 3 codes per reset                                                                                                                                    |
| Reset emails         | at most 3 per hour per email                                                                                                                                         |
| Lockout              | 5 wrong passwords → 1 min, then 2, 4, 8… at most 60 min                                                                                                              |
| Display name         | 1–50 characters, no invisible characters                                                                                                                             |
| Username             | 3–30 characters, `a-z 0-9 _`, unique, not reserved (`admin`, `root`, `support`, `api`, `me`, `profile`, `signin`, `signup`, `settings`, `help`, `null`, `undefined`) |
| Bio                  | at most 280 characters; empty → `null`                                                                                                                               |
| Request body         | at most 10 kB                                                                                                                                                        |
| Email retries        | 30 s, 1 min, 2 min, 4 min; at most 5 tries; a stuck email is retried after 5 min                                                                                     |
| Cleanup              | every 10 min; sent emails are kept 7 days                                                                                                                            |
| Breach check         | Have I Been Pwned, 2 s timeout. If it is down, the check is skipped                                                                                                  |

### 6.5 Rate limits

All limits are multiplied by `RATE_LIMIT_MULTIPLIER` (1 normally; 100 in tests).

| Action              | Window | Limit   | Counted per         |
| ------------------- | ------ | ------- | ------------------- |
| Sign up             | 1 h    | 10      | IP                  |
| Sign-up code emails | 1 h    | 3       | email               |
| Verify email        | 15 min | 30 / 10 | IP / sign-up cookie |
| Resend code         | 1 h    | 10      | IP                  |
| Sign in             | 15 min | 20 / 10 | IP / IP + email     |
| Forgot password     | 1 h    | 5 / 3   | IP / email          |
| Resend reset code   | 1 h    | 10      | IP                  |
| Reset password      | 15 min | 20 / 10 | IP / reset cookie   |
| Change password     | 15 min | 10      | user                |
| Delete account      | 15 min | 5       | user                |
| Profile writes      | 15 min | 30      | user                |

### 6.6 Error codes and user-facing messages

| Code                      | Status | Message (exact)                                                                                                                                     |
| ------------------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `VALIDATION_ERROR`        | 400    | "Please fix the highlighted fields." + `fields`                                                                                                     |
| `INVALID_JSON`            | 400    | "The request body is not valid JSON."                                                                                                               |
| `WRONG_CODE`              | 400    | "That code is not right." + `attemptsLeft`                                                                                                          |
| `INVALID_OR_EXPIRED_CODE` | 400    | Sign-up: "This sign up has expired. Please start again." / "Too many wrong codes. Please sign up again." Reset: "The code is wrong or has expired." |
| `INVALID_CREDENTIALS`     | 401    | "Invalid email or password."                                                                                                                        |
| `UNAUTHENTICATED`         | 401    | "Please sign in to continue." / lockout: "Too many wrong attempts. You've been signed out."                                                         |
| `WRONG_PASSWORD`          | 401    | "Your current password is incorrect." (still signed in)                                                                                             |
| `CSRF_FAILED`             | 403    | "Your request could not be verified. Refresh the page and try again."                                                                               |
| `NOT_FOUND`               | 404    | "Route not found."                                                                                                                                  |
| `PROFILE_NOT_FOUND`       | 404    | "You have not created a profile yet."                                                                                                               |
| `SESSION_NOT_FOUND`       | 404    | "That device session was not found."                                                                                                                |
| `ACCOUNT_EXISTS`          | 409    | "An account with this email already exists. Please sign in."                                                                                        |
| `PROFILE_EXISTS`          | 409    | "You already have a profile."                                                                                                                       |
| `USERNAME_TAKEN`          | 409    | "That username is taken."                                                                                                                           |
| `PAYLOAD_TOO_LARGE`       | 413    | "The request is too large."                                                                                                                         |
| `RATE_LIMITED`            | 429    | "Too many attempts. Please wait and try again." + `retryAfter`                                                                                      |
| `RESEND_TOO_SOON`         | 429    | "Please wait before asking for another code." + `retryAfter`                                                                                        |
| `INTERNAL_ERROR`          | 500    | "Something went wrong. Please try again."                                                                                                           |
| `SERVICE_UNAVAILABLE`     | 503    | "Something went wrong on our side. Try again in a minute."                                                                                          |

Field messages: "Enter a valid email address." · "Use at least 12 characters." · "Use at most 128 characters." ·
"Enter the 6-digit code." · "This password has appeared in a data breach. Choose another." · "Your password
must not be your email address." · "Choose a password you are not using now." · "That username is not
available."

Success messages: "We sent a 6-digit code to your email." · "We sent a new code." · "Email verified. Please
sign in." · "You are signed out." · "Already signed out." · "Signed out of your other devices." · "If an
account exists for that email, we sent a 6-digit code." · "Password updated. Please sign in." · "Password
changed. Other devices were signed out." · "Your account has been deleted." · "That device has been signed out."

### 6.7 Cookies

All cookies are HttpOnly, Secure and SameSite=Lax.

| Cookie         | Path        | Life                                                     | Holds                                  |
| -------------- | ----------- | -------------------------------------------------------- | -------------------------------------- |
| `sid`          | `/`         | Browser session; `Max-Age` 30 days only with remember me | Random session ID (stored hashed)      |
| `signup_token` | `/api/auth` | 30 min                                                   | Link to this browser's pending sign-up |
| `reset_token`  | `/api/auth` | 30 min                                                   | Link to this browser's reset           |
| `csrf_anon`    | `/`         | Browser session                                          | CSRF secret for a visitor              |

### 6.8 Data (7 tables)

| Table             | Purpose                        | Key fields                                                                                                                                    | Notes                                                      |
| ----------------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `users`           | 1 row per **verified** account | `email` (unique, lowercase), `password_hash`, `is_active`, `failed_attempts`, `lock_count`, `locked_until`, `password_changed_at`             | Deleting a user deletes their sessions, profile and resets |
| `sessions`        | 1 row per signed-in browser    | `session_id_hash`, `user_id`, `csrf_secret`, `remember_me`, `expires_at`, `last_seen_at`, `ip`, `user_agent`                                  |                                                            |
| `pending_signups` | Sign-ups not yet verified      | `signup_token_hash`, `email` (not unique), `password_hash`, `attempts`, `expires_at`                                                          |                                                            |
| `otp_codes`       | Sign-up codes                  | `pending_signup_id`, `code_hash`, `expires_at`                                                                                                | Only the newest counts                                     |
| `password_resets` | Reset requests                 | `reset_token_hash`, `user_id` (NULL = decoy), `email`, `code_hash`, `attempts`, `send_count`, `code_expires_at`, `expires_at`, `last_sent_at` | At most 1 per real user                                    |
| `profiles`        | Optional public profile        | `user_id` (primary key), `display_name`, `username` (unique, pattern check), `bio`                                                            |                                                            |
| `email_outbox`    | Emails waiting to be sent      | `to_email`, `template`, `payload`, `status`, `attempts`, `next_attempt_at`, `locked_at`, `last_error`, `sent_at`                              | No link to `users`, so the goodbye email survives          |

**Changes from the board's database diagram:**

- `users.role` was removed (there is no admin).
- Added: `users.lock_count`, `users.password_changed_at`, `sessions.remember_me`, `sessions.user_agent`.
- New tables: `password_resets`, `profiles`, `email_outbox`.

### 6.9 Emails

| Template             | Sent when                                    | Subject                                        |
| -------------------- | -------------------------------------------- | ---------------------------------------------- |
| `signup_otp`         | Sign up, resend code                         | "Your AuthProject code: {code}"                |
| `password_reset_otp` | Forgot password, resend (real accounts only) | "Your AuthProject password reset code: {code}" |
| `password_changed`   | Password reset or changed                    | "Your AuthProject password was changed"        |
| `account_deleted`    | Account deleted                              | "Your AuthProject account was deleted"         |

### 6.10 Current state of the project (2026-12-21)

| Part     | State                                                                                                                                                                                                                                                           |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Repo     | A monorepo with npm workspaces `Backend` and `FrontEnd`. The scaffolds and this document are committed and pushed to `origin/main`.                                                                                                                             |
| Backend  | Scaffold only: Express 5, `GET /health` (no database check, not yet under `/api`), and an empty Drizzle schema in `src/db/`. The guide moves it to `src/data/` and builds §6.2 in feature order: F0000 → F0001 → F0002 → F0003 → F0004 → F0005 → F0006 → F0007. |
| Frontend | The Next.js 16.5 scaffold page, with React Query, react-hook-form, zod, Tailwind 4 and Playwright installed. The guide moves `src/app` to `app/`.                                                                                                               |
| Stories  | F0000-US-1 is in progress (the scaffold has `/health` only). Every other story is not started.                                                                                                                                                                  |
| Tests    | Not started. Playwright API, E2E and rate-limit suites are planned in `testplan.md`.                                                                                                                                                                            |
| Infra    | Planned `docker-compose.yml` for Postgres (port **5433**) and Mailpit (1025, web 8025). `Backend/.env.example` still says port 5432 and must be updated.                                                                                                        |
| Guides   | `backendplan.md` is rewritten and verified. `frontendplan.md` and `testplan.md` are being rewritten in the same style, in this document's feature order, so each feature is finished (backend → frontend → tests) before the next one starts.                   |

**Design rule:** no color may be named or used as `base` anywhere in the frontend. Use the semantic tokens
(`brand`, `canvas`, `surface`, `ink`, `muted`, `line`, `danger`, `success`, `warning`).

### 6.11 Keeping this document the source of truth

- Every new behavior needs a story (§2), a workflow step (§3), at least 1 FR (§4) and at least 1 AC (§5) before
  it is built. Each FR names the ACs that verify it, and each story names the FRs that serve it.
- When a story's work is finished and its ACs pass, mark it done in the "Stories" row of §6.10.
- When a decision changes behavior, update this file first, then the guides and the code. Bump the version
  and add a line to the change log below.

| Version | Date       | Change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1.0     | 2026-12-21 | First version, from the "Auth 3" board, the three guides and the repository.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 1.1     | 2026-12-21 | Made every story and AC checkable in feature order. F0000 now holds only what works without an account (health, session check, CSRF, outbox, header, error pages). The signed-in header, cross-tab sign-out and protected pages moved to F0002 (AUTH-US-13 to AUTH-US-15). "Sign out all others" belongs to AUTH-US-14 only; AUTH-US-24 adds just its button. Signed-in session check split out as AC-30; the sign-in banners and `?email=` pre-fill moved to AC-81. Wording of AC-92 (Start again) and AC-95 (deletion message) matched to the backend. New tests named: S0, S8, V1–V4, E18, E19. **Stories and ACs were renumbered once**, which the "never reuse an ID" rule allows only because no guide, code or test used the 1.0 IDs yet. From 1.1 on, IDs are retired, never reused. |
| 1.2     | 2026-12-21 | Tables reshaped to the reference FRD format. Stories gain a **Serving FRs** column (Status moved to §6.10). New §4 Functional Requirements (FR-1 to FR-58, backend and frontend, grouped by story). ACs now list the FRs they prove and are grouped by story, with a layer in **Validated By**. Old §4–§5 are now §5–§6.                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 1.3     | 2026-12-21 | IDs follow the reference FRD convention: feature-prefixed and numbered from 1 inside each feature (`F0001-US-1`, `F0001-FR-1`, `F0001-AC-1`), replacing `AUTH-US-n`, `FR-n` and `AC-n`. The guides were renumbered to match.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 1.4     | 2026-12-21 | Only story IDs keep the feature prefix (`F0001-US-1`, numbered per feature). FRs and ACs are back to their v1.2 IDs (`FR-1` to `FR-58`, `AC-1` to `AC-108`). The guides match.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 1.5     | 2026-12-22 | Sign-up (`POST /api/auth/signup`) answers `201` instead of `202`: §3, §6.2, FR-6, FR-9, FR-44 and AC-10. Forgot-password still answers `202`. |
