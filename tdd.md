# Technical Design Document: AuthProject

Based on `frd.md` v3.3. IDs such as `F0001-US-1`, `FR-9` and `AC-10` point to that document.

## Overview

AuthProject is an email-and-password account system: an Express API with a PostgreSQL database, used by a Next.js
website.

| Feature | Endpoints | Tables added |
|---|---|---|
| Technical | health, session check | `email_outbox` |
| F0001 Sign up | sign up, verify email | `pending_signups`, `otp_codes`, `users`, `profiles` |
| F0002 Sign in / out | sign in, sign out | `sessions` |
| F0003 Profile | read, edit | — |

**Total:** 8 endpoints, 6 tables, 2 background jobs.

### Terms

| Term | Meaning |
|---|---|
| Session | One signed-in browser, found through the `sid` cookie |
| CSRF token | A value in the `X-CSRF-Token` header that proves a signed-in request came from our site. Guests have none |
| Origin check | Refusing a POST or PATCH whose `Origin` header is another website. The only CSRF check for guests |
| Pending sign-up | A sign-up whose emailed code has not been typed yet |
| Outbox | The table where emails wait until the worker sends them |

### Data model

```mermaid
erDiagram
    users ||--o{ sessions : has
    users ||--o| profiles : has
    pending_signups ||--o{ otp_codes : has
    email_outbox
```

`pending_signups` has no link to `users`, because the account does not exist yet. `email_outbox` has none either:
the sign-up email goes to an address that has no account yet.

---

## 3. Schema

All timestamps include a time zone. Every `*_hash` column stores a hash, never the original value.

### 3.1 `users`

One row per verified account.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `defaultRandom()` | PK |
| `email` | varchar(254) | no | — | Unique, always lowercase |
| `password_hash` | text | no | — | argon2id |
| `created_at` | timestamptz | no | `now()` | |
| `updated_at` | timestamptz | no | `now()` | Refreshed by Drizzle on every update |

- `email` is unique, and a check keeps it lowercase.

### 3.2 `sessions`

One row per signed-in browser. Deleting it signs that browser out.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `defaultRandom()` | PK |
| `session_id_hash` | varchar(64) | no | — | SHA-256 of the `sid` cookie |
| `user_id` | uuid | no | — | FK `users.id`, on delete cascade |
| `csrf_secret` | text | no | — | New on every rotation. Never sent to the browser |
| `expires_at` | timestamptz | no | — | Created + 12 hours |
| `last_seen_at` | timestamptz | no | — | Updated at most once a minute. Over 1 hour ago = ended |
| `created_at` | timestamptz | no | `now()` | |
| `ip` | varchar(45) | yes | — | 45 = the longest IPv6 address |
| `user_agent` | varchar(512) | yes | — | Cut to 512 characters |

- `session_id_hash` is unique: finds the session for a cookie.
- Index on `user_id`: finds all of a user's sessions.
- Index on `expires_at`: finds expired sessions for cleanup.

### 3.3 `pending_signups`

Sign-ups waiting for their code, with the profile fields typed at sign-up.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `defaultRandom()` | PK |
| `signup_token_hash` | varchar(64) | no | — | SHA-256 of the `signup_token` cookie |
| `email` | varchar(254) | no | — | **Not** unique: several browsers may try the same email |
| `password_hash` | text | no | — | argon2id. Copied to `users` after the right code |
| `display_name` | varchar(50) | no | — | Already cleaned. Copied to `profiles` after the right code |
| `username` | varchar(30) | no | — | Lowercase. **Not** unique: checked again at verify |
| `bio` | varchar(280) | yes | — | `NULL` = no bio |
| `attempts` | integer | no | `0` | Wrong codes typed. The 5th deletes the row |
| `expires_at` | timestamptz | no | — | Created + 30 minutes |
| `created_at` | timestamptz | no | `now()` | |

- `signup_token_hash` is unique: a cookie leads to one sign-up.
- Index on `email`.

### 3.4 `otp_codes`

Sign-up codes. Signing up again in the same browser replaces the sign-up and its code.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `defaultRandom()` | PK |
| `pending_signup_id` | uuid | no | — | FK `pending_signups.id`, on delete cascade |
| `code_hash` | varchar(64) | no | — | HMAC of the code, using `OTP_PEPPER` |
| `expires_at` | timestamptz | no | — | Created + 10 minutes |
| `created_at` | timestamptz | no | `now()` | |

- Index on `pending_signup_id`: finds the codes of a sign-up.

### 3.5 `profiles`

One profile per user, created with the account at verify.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `user_id` | uuid | no | — | PK, and FK `users.id`, on delete cascade |
| `display_name` | varchar(50) | no | — | Trimmed, repeated spaces removed |
| `username` | varchar(30) | no | — | Unique, lowercase |
| `bio` | varchar(280) | yes | — | `NULL` = no bio. Plain text, never HTML |
| `created_at` | timestamptz | no | `now()` | |
| `updated_at` | timestamptz | no | `now()` | Refreshed by Drizzle on every update |

- `user_id` is the primary key: a second profile is impossible.
- `username` is unique, and a check enforces `^[a-z0-9_]{3,30}$`.

### 3.6 `email_outbox`

Emails waiting to be sent, and recently finished ones.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `defaultRandom()` | PK |
| `to_email` | varchar(254) | no | — | No foreign key to `users`, on purpose |
| `template` | varchar(40) | no | — | `signup_otp` (the only email) |
| `payload` | jsonb | no | `{}` | Holds the code until the email is sent, then wiped to `{}` |
| `status` | varchar(20) | no | `'pending'` | `pending`, `processing`, `sent`, `failed` |
| `attempts` | integer | no | `0` | Goes up when a worker takes the row. At most 5 |
| `next_attempt_at` | timestamptz | no | `now()` | The worker ignores the row before this time |
| `locked_at` | timestamptz | yes | — | When a worker took the row |
| `last_error` | text | yes | — | Cut to 500 characters |
| `sent_at` | timestamptz | yes | — | |
| `created_at` | timestamptz | no | `now()` | Used to count emails per hour |

- Checks allow only the listed `template` and `status` values.
- Index on `status, next_attempt_at`: finds the emails that are due.
- Index on `to_email, template, created_at`: counts recent emails to one address.

---

## 4. Endpoints

| # | Endpoint | Purpose | Sign-in needed |
|---|---|---|---|
| 4.1 | `GET /api/health` | Check the API and database | no |
| 4.2 | `GET /api/auth/session` | Who am I, plus my CSRF token | yes |
| 4.3 | `POST /api/auth/signup` | Start a sign-up | no |
| 4.4 | `POST /api/auth/verify-email` | Create the account with the code | no |
| 4.5 | `POST /api/auth/signin` | Sign in | no |
| 4.6 | `POST /api/auth/signout` | Sign out | no |
| 4.7 | `GET /api/profile` | Read my profile | yes |
| 4.8 | `PATCH /api/profile` | Edit my profile | yes |

**What each endpoint does.** Checks run top to bottom; the first one that fails answers. "Origin" means a foreign
`Origin` header → `403 FORBIDDEN`. The shared errors in §4.0 (bad JSON, body too large, database down) can come from
any endpoint and are not repeated here.

| # | Sends | Checks, in order | Does | Returns |
|---|---|---|---|---|
| 4.1 | nothing | — | Runs `select 1` on the database | `200 { status: 'ok' }`<br>Database down → `503` |
| 4.2 | `sid` | 1. A valid session: no `sid` cookie → `401` straight away, nothing to check. With a `sid`: the session is known, under 12 h old and used in the last hour | Reads who is signed in; updates "last seen" at most once a minute | `200 { user, csrfToken }`<br>`401 UNAUTHORIZED` |
| 4.3 | `{ email, password, displayName, username, bio? }` | 1. Origin<br>2. Rate limit: 10 per hour per IP<br>3. Field rules<br>4. Email has no account<br>5. Username not taken<br>6. Password is not the email<br>7. At most 3 code emails per hour to this email | Hashes the password; in one transaction replaces this browser's old sign-up, saves the pending sign-up with the profile fields and its code, and queues the code email | `201 { message, next }` + `signup_token` cookie (30 min)<br>`400 VALIDATION_ERROR`, `409 ACCOUNT_EXISTS`, `409 USERNAME_TAKEN`, `429 RATE_LIMITED` |
| 4.4 | `{ code }` + the `signup_token` cookie | 1. Origin<br>2. Rate limit: 30 per 15 min per IP, 10 per sign-up<br>3. Code is 6 digits<br>4. The sign-up exists and hasn't expired<br>5. The code matches (5 tries) | In one transaction creates the `users` row and its `profiles` row, then deletes the sign-up. Does **not** sign in | `200 { message, redirect: '/signin' }`, cookie cleared<br>`400 WRONG_CODE` (+ `attemptsLeft`), `400 INVALID_OR_EXPIRED_CODE`, `409 ACCOUNT_EXISTS`, `409 USERNAME_TAKEN` |
| 4.5 | `{ email, password, returnTo? }` | 1. Origin<br>2. Rate limit: 20 per 15 min per IP, 10 per IP + email<br>3. Field rules<br>4. The account exists<br>5. The password matches | Replaces this browser's old session, keeps at most 10 sessions per user, creates a new session with a new CSRF secret; makes `returnTo` safe | `200 { user, csrfToken, redirect }` + `sid` cookie (no `Max-Age`)<br>`401 INVALID_CREDENTIALS`, always the same body |
| 4.6 | `{}` + `sid` | 1. Origin<br>2. With a session: the CSRF token<br>3. The body is empty | Deletes this browser's session only, then clears the cookie | `200 { message: 'You are signed out.' }`, `sid` cleared<br>No session → `200` "Already signed out."<br>`403`, `400`; database down → `503`, cookie kept |
| 4.7 | `sid` | 1. A valid session | Reads the profile of the user in the session (never an ID from the request) | `200 { profile }`<br>`401 UNAUTHORIZED` |
| 4.8 | the changed fields + `sid` + `X-CSRF-Token` | 1. Origin<br>2. With a session: the CSRF token<br>3. A valid session (none → `401`)<br>4. Rate limit: 30 per 15 min per user<br>5. Field rules, at least one field, no unknown key<br>6. Username not taken | Updates only the fields sent | `200 { profile }`<br>`400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `403 FORBIDDEN`, `409 USERNAME_TAKEN`, `429 RATE_LIMITED` |

### 4.0 Shared by every endpoint

Technical · FR-2, FR-4, FR-5, FR-27, FR-28 · AC-3, AC-4, AC-64 to AC-70

**Request chain:** security headers → JSON body → cookies → session check → CSRF check → sign-in check → rate limit →
validation → controller → service.

**Headers:** `Content-Type: application/json` when there is a body. `X-CSRF-Token` on every POST, PATCH and DELETE made with a
session. Guest requests (sign up, verify email, sign in) send no token: the Origin check alone protects them (FR-5).

**Error body.** `fields`, `attemptsLeft` and `retryAfter` appear only when they apply:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Please fix the highlighted fields.", "fields": { "email": "Enter a valid email address." } } }
```

**Errors any endpoint can return.** The endpoints below list only their own errors.

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | A field is wrong, or an unknown field was sent |
| 400 | `INVALID_JSON` | The body is not valid JSON |
| 401 | `UNAUTHORIZED` | Sign-in is needed |
| 403 | `FORBIDDEN` | A foreign origin, or (with a session) a missing or wrong CSRF token |
| 404 | `NOT_FOUND` | Unknown route |
| 413 | `PAYLOAD_TOO_LARGE` | The body is over 10 kB |
| 429 | `RATE_LIMITED` | Too many requests. Has `retryAfter` |
| 500 | `INTERNAL_ERROR` | A bug |
| 503 | `SERVICE_UNAVAILABLE` | The database is down |

**Validation messages**

| Field | Messages |
|---|---|
| `email` | "Enter a valid email address." · "That email address is too long." |
| New password | "Use at least 12 characters." · "Use at most 128 characters." · "Your password must not be your email address." |
| Existing password | "Enter your password." |
| `code` | "Enter the 6-digit code." |
| `displayName` | "Enter a display name." · "Use at most 50 characters." · "Display name has invalid characters." |
| `username` | "Use 3–30 letters, numbers or underscores." · "That username is not available." (reserved) |
| `bio` | "Use at most 280 characters." |

**Profile fields** (sign-up and edit)

| Field | Type | Validation |
|---|---|---|
| `displayName` | string | Spaces trimmed and squashed, 1–50 characters, no invisible characters |
| `username` | string | Trimmed, lowercased, 3–30 of `a-z 0-9 _`, not reserved |
| `bio` | string or `null` | Trimmed, at most 280 characters. Empty becomes `null`. Stored as typed, never as HTML |

**Cookies** are HttpOnly, Secure and SameSite=Lax. **Auth and profile replies** are never cached.

---

### 4.1 `GET /api/health`

Technical · FR-1, FR-2 · AC-1

**Request:** none

**Response** `200`

```json
{ "status": "ok" }
```

**Logic:** run `select 1`. If the database does not answer → 503.

---

### 4.2 `GET /api/auth/session`

Technical, F0002-US-1, F0002-US-3 · FR-3, FR-20, FR-21 · AC-2, AC-30, AC-32, AC-33, AC-69 · Needs sign-in

**Request:** the `sid` cookie

**Response** `200`

```json
{ "user": { "id": "3f0c2b9e-7a41-4c55-9d1e-0b8a6f2d1c34", "email": "alice@example.com", "displayName": "Alice Smith" }, "csrfToken": "9f2c4e…" }
```

| Error | Code | When |
|---|---|---|
| 401 | `UNAUTHORIZED` | No session, or it has ended. The frontend reads this as "not signed in" |

**Logic**
1. `loadSession` finds the session, as it does on every request. Past 12 hours, or unused for 1 hour → deleted.
   `last_seen_at` is updated at most once a minute.
2. `requireAuth`: no session → 401.
3. `getSessionUser` (the display name comes from `profiles`), and a token made from the session's secret.

---

### 4.3 `POST /api/auth/signup`

F0001-US-1 · FR-6, FR-8 to FR-12 · AC-7 to AC-16 · Limit: 10 per hour per IP

**Request**

```json
{ "email": "alice@example.com", "password": "correct horse battery", "displayName": "Alice Smith", "username": "alice_01", "bio": "Hello!" }
```

| Field | Type | Required | Validation |
|---|---|---|---|
| `email` | string | yes | Trimmed, lowercased, valid address, at most 254 characters |
| `password` | string | yes | 12–128 characters, never trimmed, not the email |
| `displayName` | string | yes | Profile field rules (§4.0) |
| `username` | string | yes | Profile field rules (§4.0) |
| `bio` | string or `null` | no | Profile field rules (§4.0) |

**Response** `201`. Sets `signup_token` (30 minutes)

```json
{ "message": "We sent a 6-digit code to your email.", "next": "verify-email" }
```

| Error | Code | When |
|---|---|---|
| 409 | `ACCOUNT_EXISTS` | The email has an account |
| 409 | `USERNAME_TAKEN` | Another account has this username. Has `fields.username` |
| 429 | `RATE_LIMITED` | 3 code emails already went to this email in the last hour |

**Logic** (`signup`)
1. `findUserByEmail`: found → 409 `ACCOUNT_EXISTS`.
2. `findProfileByUsername`: found → 409 `USERNAME_TAKEN`.
3. Check that the password is not the email.
4. `assertCodeEmailQuota`: 3 already → 429.
5. Hash the password; create the token and the code.
6. In one transaction: delete this browser's old sign-up, `insertPending` (with the profile fields), `insertOtp`,
   `enqueueEmail` (`signup_otp`).

To get a new code, the visitor signs up again in the same browser. The old sign-up and its code are replaced.

---

### 4.4 `POST /api/auth/verify-email`

F0001-US-2 · FR-13, FR-14 · AC-17 to AC-24 · Limit: 30 per 15 min per IP, 10 per sign-up cookie

**Request** + `signup_token` cookie

```json
{ "code": "042913" }
```

| Field | Type | Required | Validation |
|---|---|---|---|
| `code` | string | yes | Trimmed, exactly 6 digits |

**Response** `200`. Clears `signup_token`; does not sign the user in

```json
{ "message": "Email verified. Please sign in.", "redirect": "/signin" }
```

| Error | Code | When |
|---|---|---|
| 400 | `WRONG_CODE` | Wrong or expired code. Has `attemptsLeft` |
| 400 | `INVALID_OR_EXPIRED_CODE` | No cookie, expired sign-up, or 5th wrong code. Clears the cookie |
| 409 | `ACCOUNT_EXISTS` | Another browser verified this email first. Clears the cookie |
| 409 | `USERNAME_TAKEN` | Another account took the username after sign-up. Deletes the sign-up and clears the cookie |

**Logic** (`verifyEmail`, one transaction)
1. `findActivePendingForUpdate` finds and locks the sign-up: none → 400.
2. Compare the code with `findNewestOtp`.
3. Wrong → `incrementAttempts`. The 5th deletes the sign-up. The transaction commits before the error is thrown, so the
   count is kept.
4. Right → insert the `users` row and its `profiles` row from the stored fields, then delete the sign-up.
5. The username's unique rule fails → delete the sign-up, commit, then 409 `USERNAME_TAKEN`. No account is created.

---

### 4.5 `POST /api/auth/signin`

F0002-US-1, F0002-US-3 · FR-15 to FR-19 · AC-25 to AC-29, AC-31, AC-34, AC-53 · Limit: 20 per 15 min
per IP, 10 per IP + email

**Request**

```json
{ "email": "alice@example.com", "password": "correct horse battery", "returnTo": "/profile" }
```

| Field | Type | Required | Validation |
|---|---|---|---|
| `email` | string | yes | Trimmed, lowercased, valid address, at most 254 characters |
| `password` | string | yes | 1–128 characters |
| `returnTo` | string | no | At most 2048 characters. An unsafe path becomes `/` |

**Response** `200`. Sets `sid` with no `Max-Age`, so it ends when the browser closes. The session lasts at most 12 hours

```json
{ "user": { "id": "3f0c2b9e-7a41-4c55-9d1e-0b8a6f2d1c34", "email": "alice@example.com", "displayName": "Alice Smith" }, "csrfToken": "9f2c4e…", "redirect": "/profile" }
```

| Error | Code | When |
|---|---|---|
| 401 | `INVALID_CREDENTIALS` | Unknown email or wrong password. Always the same body |

**Logic** (`signIn`)
1. `findUserByEmail`. Unknown → a dummy password check, so the timing is the same, then 401.
2. `verifyPassword`: wrong → 401. There is no lockout; the rate limits slow down guessing.
3. `rotateSession`, in one transaction: delete this browser's old session, keep at most 10 sessions, insert the new
   session with a new CSRF secret.
4. `safeRedirectPath` checks `returnTo`. Anything that could lead to another site, even encoded, becomes `/`.

---

### 4.6 `POST /api/auth/signout`

F0002-US-4 · FR-22, FR-23 · AC-35 to AC-39 · No CSRF token needed without a session

**Request**

```json
{}
```

**Validation:** the body must be empty. Any key, such as `scope`, → 400 `VALIDATION_ERROR`. There is no `GET` (404).

**Response** `200`. Clears `sid`

```json
{ "message": "You are signed out." }
```

Without a session the message is "Already signed out."

**Logic** (`signOut`)
1. No session → 200.
2. `deleteSessionById` deletes this browser's session only. Other browsers stay signed in.
3. Clear the cookie only after the delete worked. On a 503 it is kept, so the user can retry.

---

### 4.7 `GET /api/profile`

F0003-US-1 · FR-24, FR-25 · AC-40, AC-62, AC-63

**Request:** none

**Response** `200`. Every account has a profile

```json
{ "profile": { "displayName": "Alice Smith", "username": "alice_01", "bio": "Hello!", "createdAt": "2026-12-23T10:00:00.000Z", "updatedAt": "2026-12-23T10:00:00.000Z" } }
```

**Logic:** `findProfile` with the user ID from the session, never from the request.

---

### 4.8 `PATCH /api/profile`

F0003-US-2 · FR-9, FR-24, FR-26, FR-27 · AC-41 to AC-44 · Limit: 30 per 15 min per user

**Request:** only the fields that change

```json
{ "bio": "New bio" }
```

**Validation:** at least one of `displayName`, `username`, `bio`. Each follows the profile field rules (§4.0). `{}` or an
unknown key → 400.

**Response** `200`: the same body as §4.7

| Error | Code | When |
|---|---|---|
| 409 | `USERNAME_TAKEN` | Another user has this username |

**Logic:** `updateProfile` changes only the fields sent; the others stay the same. The username's unique rule decides
the 409.

---

### 4.9 Background jobs

Both run in the worker process.

| Job | Runs | Does |
|---|---|---|
| Send emails (`processOutboxOnce`) · FR-6, FR-7 · AC-5, AC-6 | Every 2 seconds when idle | Sends up to 10 due emails. Wipes the payload once sent. Retries after 30 s, 1, 2 and 4 min, then marks `failed`. Never sends an expired code |
| Clean up (`cleanupOnce`) · FRD §3.1 | At start, then every 10 minutes | Deletes expired sessions, sign-ups and codes, and finished emails older than 7 days |
