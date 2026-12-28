# Technical Design Document: AuthProject

Based on `frd.md` v1.5. IDs such as `F0001-US-1`, `FR-9` and `AC-10` point to that document.

## Overview

AuthProject is an email-and-password account system: an Express API with a PostgreSQL database, used by a Next.js
website.

| Feature | Endpoints | Tables added |
|---|---|---|
| F0000 Foundations | health, session check | `email_outbox` |
| F0001 Sign up | sign up, verify email, resend code | `pending_signups`, `otp_codes`, `users` |
| F0002 Sign in / out | sign in, sign out | `sessions` |
| F0003 Reset password | request, resend code, reset | `password_resets` |
| F0004 Change password | change password | — |
| F0005 Profile | read, create, edit | `profiles` |
| F0006 Delete account | delete account | — |
| F0007 My devices | list, sign out one | — |

**Total:** 17 endpoints, 7 tables, 2 background jobs.

### Terms

| Term | Meaning |
|---|---|
| Session | One signed-in browser, found through the `sid` cookie |
| CSRF token | A value in the `X-CSRF-Token` header that proves the request came from our site |
| Pending sign-up | A sign-up whose emailed code has not been typed yet |
| Decoy reset | A reset for an email with no active account. It looks real, but sends no email |
| Lockout | Sign-in refused for a while after 5 wrong passwords in a row |
| Outbox | The table where emails wait until the worker sends them |

### Data model

```mermaid
erDiagram
    users ||--o{ sessions : has
    users ||--o| profiles : has
    users |o--o| password_resets : requests
    pending_signups ||--o{ otp_codes : has
    email_outbox
```

`pending_signups` has no link to `users`, because the account does not exist yet. `email_outbox` has none, so the
"account deleted" email survives the deletion.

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
| `is_active` | boolean | no | `true` | `false` = disabled account |
| `failed_attempts` | integer | no | `0` | Wrong passwords in a row |
| `lock_count` | integer | no | `0` | Locks so far. Makes each next lock longer |
| `locked_until` | timestamptz | yes | — | In the future = locked |
| `password_changed_at` | timestamptz | no | `now()` | Set by reset and change password |
| `created_at` | timestamptz | no | `now()` | |
| `updated_at` | timestamptz | no | `now()` | Refreshed by Drizzle on every update |

- `email` is unique, and a check keeps it lowercase.

### 3.2 `sessions`

One row per signed-in browser. Deleting it signs that browser out.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `defaultRandom()` | PK. Safe to show in the devices list |
| `session_id_hash` | varchar(64) | no | — | SHA-256 of the `sid` cookie |
| `user_id` | uuid | no | — | FK `users.id`, on delete cascade |
| `csrf_secret` | text | no | — | New on every rotation. Never sent to the browser |
| `remember_me` | boolean | no | `false` | Decides the lifetime and idle limit |
| `expires_at` | timestamptz | no | — | 12 hours, or 30 days with remember me |
| `last_seen_at` | timestamptz | no | — | Updated at most once a minute |
| `created_at` | timestamptz | no | `now()` | |
| `ip` | varchar(45) | yes | — | 45 = the longest IPv6 address |
| `user_agent` | varchar(512) | yes | — | Cut to 512 characters |

- `session_id_hash` is unique: finds the session for a cookie.
- Index on `user_id`: finds all of a user's sessions.
- Index on `expires_at`: finds expired sessions for cleanup.

### 3.3 `pending_signups`

Sign-ups waiting for their code.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `defaultRandom()` | PK |
| `signup_token_hash` | varchar(64) | no | — | SHA-256 of the `signup_token` cookie |
| `email` | varchar(254) | no | — | **Not** unique: several browsers may try the same email |
| `password_hash` | text | no | — | argon2id. Copied to `users` after the right code |
| `attempts` | integer | no | `0` | Wrong codes typed. The 5th deletes the row |
| `expires_at` | timestamptz | no | — | Created + 30 minutes |
| `created_at` | timestamptz | no | `now()` | |

- `signup_token_hash` is unique: a cookie leads to one sign-up.
- Index on `email`.

### 3.4 `otp_codes`

Sign-up codes. Only the newest one works.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `defaultRandom()` | PK |
| `pending_signup_id` | uuid | no | — | FK `pending_signups.id`, on delete cascade |
| `code_hash` | varchar(64) | no | — | HMAC of the code, using `OTP_PEPPER` |
| `expires_at` | timestamptz | no | — | Created + 10 minutes |
| `created_at` | timestamptz | no | `now()` | Decides which code is newest, and the 60-second wait |

- Index on `pending_signup_id`: finds the codes of a sign-up.

### 3.5 `password_resets`

Reset requests, real or decoy.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `defaultRandom()` | PK |
| `reset_token_hash` | varchar(64) | no | — | SHA-256 of the `reset_token` cookie |
| `user_id` | uuid | yes | — | FK `users.id`, on delete cascade. `NULL` = decoy |
| `email` | varchar(254) | no | — | The email that was typed |
| `code_hash` | varchar(64) | no | — | HMAC of the newest code |
| `attempts` | integer | no | `0` | Wrong codes typed. The 5th deletes the row |
| `send_count` | integer | no | `1` | Codes issued, at most 3 |
| `code_expires_at` | timestamptz | no | — | Newest code + 10 minutes |
| `expires_at` | timestamptz | no | — | Created + 30 minutes |
| `last_sent_at` | timestamptz | no | — | Drives the 60-second wait |
| `created_at` | timestamptz | no | `now()` | |

- `reset_token_hash` is unique: a cookie leads to one reset.
- `user_id` is unique when not `NULL`: one reset per real user.
- Index on `email`.

### 3.6 `profiles`

One optional profile per user.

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

### 3.7 `email_outbox`

Emails waiting to be sent, and recently finished ones.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `defaultRandom()` | PK |
| `to_email` | varchar(254) | no | — | No foreign key to `users`, on purpose |
| `template` | varchar(40) | no | — | `signup_otp`, `password_reset_otp`, `password_changed`, `account_deleted` |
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
| 4.2 | `GET /api/auth/session` | Who am I, plus a CSRF token | no |
| 4.3 | `POST /api/auth/signup` | Start a sign-up | no |
| 4.4 | `POST /api/auth/verify-email` | Create the account with the code | no |
| 4.5 | `POST /api/auth/resend-otp` | Send a new sign-up code | no |
| 4.6 | `POST /api/auth/signin` | Sign in | no |
| 4.7 | `POST /api/auth/signout` | Sign out | no |
| 4.8 | `POST /api/auth/forgot-password` | Request a reset code | no |
| 4.9 | `POST /api/auth/forgot-password/resend` | Send a new reset code | no |
| 4.10 | `POST /api/auth/reset-password` | Set a new password with the code | no |
| 4.11 | `POST /api/account/password` | Change the password | yes |
| 4.12 | `GET /api/profile` | Read my profile | yes |
| 4.13 | `POST /api/profile` | Create my profile | yes |
| 4.14 | `PATCH /api/profile` | Edit my profile | yes |
| 4.15 | `DELETE /api/account` | Delete my account | yes |
| 4.16 | `GET /api/account/sessions` | List my devices | yes |
| 4.17 | `DELETE /api/account/sessions/:id` | Sign out one device | yes |

### 4.0 Shared by every endpoint

F0000-US-3 · FR-2, FR-4, FR-5, FR-39, FR-40 · AC-3, AC-4, AC-98 to AC-106

**Request chain:** security headers → JSON body → cookies → session check → CSRF check → sign-in check → rate limit →
validation → controller → service.

**Headers:** `Content-Type: application/json` when there is a body. `X-CSRF-Token` on every POST, PATCH and DELETE.

**Error body.** `fields`, `attemptsLeft` and `retryAfter` appear only when they apply:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Please fix the highlighted fields.", "fields": { "email": "Enter a valid email address." } } }
```

**Errors any endpoint can return.** The endpoints below list only their own errors.

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | A field is wrong, or an unknown field was sent |
| 400 | `INVALID_JSON` | The body is not valid JSON |
| 401 | `UNAUTHENTICATED` | Sign-in is needed |
| 403 | `CSRF_FAILED` | Missing or wrong CSRF token, or a foreign origin |
| 404 | `NOT_FOUND` | Unknown route |
| 413 | `PAYLOAD_TOO_LARGE` | The body is over 10 kB |
| 429 | `RATE_LIMITED` | Too many requests. Has `retryAfter` |
| 500 | `INTERNAL_ERROR` | A bug |
| 503 | `SERVICE_UNAVAILABLE` | The database is down |

**Validation messages**

| Field | Messages |
|---|---|
| `email` | "Enter a valid email address." · "That email address is too long." |
| New password | "Use at least 12 characters." · "Use at most 128 characters." · "Your password must not be your email address." · "This password has appeared in a data breach. Choose another." |
| Existing password | "Enter your password." |
| `code` | "Enter the 6-digit code." |
| `displayName` | "Enter a display name." · "Use at most 50 characters." · "Display name has invalid characters." |
| `username` | "Use 3–30 letters, numbers or underscores." · "That username is not available." |
| `bio` | "Use at most 280 characters." |

**Cookies** are HttpOnly, Secure and SameSite=Lax. **Auth, account and profile replies** are never cached.

---

### 4.1 `GET /api/health`

F0000-US-1 · FR-1, FR-2 · AC-1

**Request:** none

**Response** `200`

```json
{ "status": "ok" }
```

**Logic:** run `select 1`. If the database does not answer → 503.

---

### 4.2 `GET /api/auth/session`

F0000-US-2, F0002-US-1, F0002-US-3 · FR-3, FR-21, FR-22, FR-23 · AC-2, AC-30, AC-34, AC-35, AC-36

**Request:** none

**Response** `200`, visitor. Sets `csrf_anon` if it is missing

```json
{ "authenticated": false, "csrfToken": "9f2c4e…" }
```

**Response** `200`, signed in. `displayName` is `null` without a profile

```json
{ "authenticated": true, "user": { "id": "3f0c2b9e-7a41-4c55-9d1e-0b8a6f2d1c34", "email": "alice@example.com", "displayName": "Alice Smith" }, "csrfToken": "9f2c4e…" }
```

**Logic**
1. `loadSession` finds the session, as it does on every request. Expired → deleted. Disabled account → all its sessions
   deleted. `last_seen_at` is updated at most once a minute.
2. Signed in → `getSessionUser`, and a token made from the session's secret.
3. Visitor → a token made from the `csrf_anon` secret.

---

### 4.3 `POST /api/auth/signup`

F0001-US-1, F0001-US-3 · FR-6, FR-8, FR-9, FR-10, FR-14 · AC-7 to AC-11, AC-19, AC-22 · Limit: 10 per hour per IP

**Request**

```json
{ "email": "alice@example.com", "password": "correct horse battery" }
```

| Field | Type | Required | Validation |
|---|---|---|---|
| `email` | string | yes | Trimmed, lowercased, valid address, at most 254 characters |
| `password` | string | yes | 12–128 characters, never trimmed, not the email, not breached |

**Response** `201`. Sets `signup_token` (30 minutes)

```json
{ "message": "We sent a 6-digit code to your email.", "next": "verify-email" }
```

| Error | Code | When |
|---|---|---|
| 409 | `ACCOUNT_EXISTS` | The email has an account |
| 429 | `RATE_LIMITED` | 3 code emails already went to this email in the last hour |

**Logic** (`signup`)
1. `findUserByEmail`: found → 409.
2. Check the password against the email and `isBreachedPassword`. If that service is down, skip the check.
3. `assertCodeEmailQuota`: 3 already → 429.
4. Hash the password; create the token and the code.
5. In one transaction: delete this browser's old sign-up, `insertPending`, `insertOtp`, `enqueueEmail` (`signup_otp`).

---

### 4.4 `POST /api/auth/verify-email`

F0001-US-2 · FR-11, FR-12 · AC-12 to AC-18 · Limit: 30 per 15 min per IP, 10 per sign-up cookie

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

**Logic** (`verifyEmail`, one transaction)
1. `findActivePendingForUpdate` finds and locks the sign-up: none → 400.
2. Compare the code with `findNewestOtp`.
3. Wrong → `incrementAttempts`. The 5th deletes the sign-up. The transaction commits before the error is thrown, so the
   count is kept.
4. Right → insert the `users` row and delete the sign-up.

---

### 4.5 `POST /api/auth/resend-otp`

F0001-US-3 · FR-6, FR-13, FR-14 · AC-20 to AC-23 · Limit: 10 per hour per IP

**Request** + `signup_token` cookie

```json
{}
```

**Response** `200`

```json
{ "message": "We sent a new code." }
```

| Error | Code | When |
|---|---|---|
| 400 | `INVALID_OR_EXPIRED_CODE` | No active sign-up for this cookie. Clears the cookie |
| 429 | `RESEND_TOO_SOON` | Less than 60 seconds since the last code. Has `retryAfter` |
| 429 | `RATE_LIMITED` | 3 code emails already went to this email in the last hour |

**Logic** (`resendOtp`)
1. `findActivePending`: none → 400.
2. Check the 60-second wait and `assertCodeEmailQuota`.
3. In one transaction: `insertOtp`, `resetAttempts`, `enqueueEmail` (`signup_otp`). Only the newest code works.

---

### 4.6 `POST /api/auth/signin`

F0002-US-1, F0002-US-2, F0002-US-3 · FR-15 to FR-20 · AC-24 to AC-29, AC-31 to AC-33, AC-37 · Limit: 20 per 15 min per
IP, 10 per IP + email

**Request**

```json
{ "email": "alice@example.com", "password": "correct horse battery", "rememberMe": true, "returnTo": "/profile" }
```

| Field | Type | Required | Validation |
|---|---|---|---|
| `email` | string | yes | Trimmed, lowercased, valid address, at most 254 characters |
| `password` | string | yes | 1–128 characters |
| `rememberMe` | boolean | no | Default `false` |
| `returnTo` | string | no | At most 2048 characters. An unsafe path becomes `/` |

**Response** `200`. Sets `sid`: 30 days with remember me, otherwise until the browser closes

```json
{ "user": { "id": "3f0c2b9e-7a41-4c55-9d1e-0b8a6f2d1c34", "email": "alice@example.com", "displayName": "Alice Smith" }, "csrfToken": "9f2c4e…", "redirect": "/profile" }
```

| Error | Code | When |
|---|---|---|
| 401 | `INVALID_CREDENTIALS` | Unknown email, wrong password, locked or disabled account. Always the same body |

**Logic** (`signIn`)
1. `findUserByEmail`, then `clearExpiredLock`. Unknown or locked → a dummy password check, so the timing is the same, then
   401.
2. `verifyPassword`: wrong → `recordFailedPassword`, 401. The 5th locks the account for 1, 2, 4… minutes, at most 60.
3. Disabled account → 401.
4. `rotateSession`, in one transaction: delete this browser's old session, keep at most 10 sessions, reset the lockout,
   insert the new session.
5. `safeRedirectPath` checks `returnTo`. Anything that could lead to another site, even encoded, becomes `/`.

---

### 4.7 `POST /api/auth/signout`

F0002-US-5, F0007-US-2 · FR-24, FR-25 · AC-38 to AC-44 · No CSRF token needed without a session

**Request**

```json
{ "scope": "others" }
```

| Field | Type | Required | Validation |
|---|---|---|---|
| `scope` | string | no | `this` (default), `others` or `all` |

**Response** `200`. Clears `sid`, except for `others`

```json
{ "message": "Signed out of your other devices.", "revokedCount": 2 }
```

`revokedCount` is sent only for `others`. The message for `this` and `all` is "You are signed out.", and without a session
"Already signed out."

**Logic** (`signOut`)
1. No session → 200.
2. Delete this session, the other sessions, or all of them.
3. Clear the cookie only after the delete worked. On a 503 it is kept, so the user can retry.

---

### 4.8 `POST /api/auth/forgot-password`

F0003-US-1 · FR-6, FR-26 · AC-45, AC-52 · Limit: 5 per hour per IP, 3 per email

**Request**

```json
{ "email": "alice@example.com" }
```

| Field | Type | Required | Validation |
|---|---|---|---|
| `email` | string | yes | Trimmed, lowercased, valid address, at most 254 characters |

**Response** always `202`, whether or not the account exists. Sets `reset_token` (30 minutes)

```json
{ "message": "If an account exists for that email, we sent a 6-digit code.", "next": "reset-password" }
```

**Logic** (`forgotPassword`)
1. `findUserByEmail`: unknown or disabled → decoy.
2. In one transaction: delete the older resets, `insertReset`, and `enqueueEmail` (`password_reset_otp`) for a real account
   only.

---

### 4.9 `POST /api/auth/forgot-password/resend`

F0003-US-2 · FR-6, FR-27 · AC-46 · Limit: 10 per hour per IP

**Request** + `reset_token` cookie

```json
{}
```

**Response** `200`

```json
{ "message": "If an account exists for that email, we sent a new code." }
```

| Error | Code | When |
|---|---|---|
| 400 | `INVALID_OR_EXPIRED_CODE` | No active reset for this cookie. Clears the cookie |
| 429 | `RESEND_TOO_SOON` | Less than 60 seconds since the last code. Has `retryAfter` |
| 429 | `RATE_LIMITED` | 3 codes already issued for this reset |

**Logic** (`resendResetCode`)
1. `findActiveReset`: none → 400.
2. Check the 60-second wait and the 3-code limit. Decoys behave the same.
3. In one transaction: `replaceResetCode`, and `enqueueEmail` (`password_reset_otp`) for a real reset only.

**Undecided:** FR-26 allows 3 reset emails per hour per email address, but resends are not counted, so 9 are possible.

---

### 4.10 `POST /api/auth/reset-password`

F0003-US-3 · FR-6, FR-8, FR-28, FR-29 · AC-47 to AC-52 · Limit: 20 per 15 min per IP, 10 per reset cookie

**Request** + `reset_token` cookie

```json
{ "code": "042913", "newPassword": "purple lamp river stone" }
```

| Field | Type | Required | Validation |
|---|---|---|---|
| `code` | string | yes | Trimmed, exactly 6 digits |
| `newPassword` | string | yes | 12–128 characters, never trimmed, not the email, not breached |

**Response** `200`. Clears `reset_token` and `sid`; does not sign the user in

```json
{ "message": "Password updated. Please sign in.", "redirect": "/signin" }
```

| Error | Code | When |
|---|---|---|
| 400 | `INVALID_OR_EXPIRED_CODE` | Wrong, used or expired code, expired reset, or decoy. Always the same message |

**Logic** (`resetPassword`)
1. Check the new password first, so a bad one does not use up a code try.
2. `findActiveResetForUpdate` finds and locks the reset: none → 400.
3. Wrong code → `incrementResetAttempts`. The 5th deletes the reset.
4. Right code, in one transaction: save the password, `resetLockout`, `deleteAllSessionsForUser`, delete the reset,
   `enqueueEmail` (`password_changed`).

---

### 4.11 `POST /api/account/password`

F0004-US-1 · FR-6, FR-8, FR-30, FR-31, FR-32 · AC-53 to AC-58 · Limit: 10 per 15 min per user

**Request**

```json
{ "currentPassword": "correct horse battery", "newPassword": "purple lamp river stone" }
```

| Field | Type | Required | Validation |
|---|---|---|---|
| `currentPassword` | string | yes | 1–128 characters |
| `newPassword` | string | yes | 12–128 characters, never trimmed, not the email, not breached, not the current password |

**Response** `200`. Sets a new `sid`, keeping remember me and the end time

```json
{ "message": "Password changed. Other devices were signed out.", "csrfToken": "9f2c4e…", "redirect": "/profile" }
```

| Error | Code | When |
|---|---|---|
| 401 | `WRONG_PASSWORD` | Wrong current password. The user stays signed in |
| 401 | `UNAUTHENTICATED` | 5th wrong password: signed out everywhere. Or another request changed the password first |

**Logic** (`changePassword`)
1. `confirmCurrentPassword`: wrong → counts toward the lockout.
2. Check and hash the new password.
3. `rotateSession`, in one transaction: delete all sessions, save the password, `resetLockout`, `enqueueEmail`
   (`password_changed`), insert a new session.

---

### 4.12 `GET /api/profile`

F0005-US-1, F0005-US-2 · FR-30, FR-33 · AC-59

**Request:** none

**Response** `200`. `profile` is `null` if there is none

```json
{ "profile": { "displayName": "Alice Smith", "username": "alice_01", "bio": "Hello!", "createdAt": "2026-12-23T10:00:00.000Z", "updatedAt": "2026-12-23T10:00:00.000Z" } }
```

**Logic:** `findProfile` with the user ID from the session.

---

### 4.13 `POST /api/profile`

F0005-US-1 · FR-30, FR-33, FR-34 · AC-60 to AC-63, AC-66 · Limit: 30 profile writes per 15 min per user

**Request**

```json
{ "displayName": "Alice Smith", "username": "alice_01", "bio": "Hello!" }
```

| Field | Type | Required | Validation |
|---|---|---|---|
| `displayName` | string | yes | Spaces tidied, 1–50 characters, no invisible characters |
| `username` | string | yes | Trimmed, lowercased, 3–30 of `a-z 0-9 _`, not reserved, unique |
| `bio` | string or `null` | no | Trimmed, at most 280 characters. Empty becomes `null` |

**Response** `201`: the same body as §4.12

| Error | Code | When |
|---|---|---|
| 409 | `PROFILE_EXISTS` | The user already has a profile |
| 409 | `USERNAME_TAKEN` | Another user has this username |

**Logic:** `insertProfile`. The database's unique rules decide both 409 cases.

---

### 4.14 `PATCH /api/profile`

F0005-US-2 · FR-30, FR-33, FR-34, FR-35 · AC-62 to AC-66 · Limit: shared with §4.13

**Request:** only the fields that change

```json
{ "bio": "New bio" }
```

**Validation:** at least one field. Each field follows the rules in §4.13, but none is required.

**Response** `200`: the same body as §4.12

| Error | Code | When |
|---|---|---|
| 404 | `PROFILE_NOT_FOUND` | The user has no profile yet |
| 409 | `USERNAME_TAKEN` | Another user has this username |

**Logic:** `updateProfile` changes only the fields sent.

---

### 4.15 `DELETE /api/account`

F0006-US-1 · FR-6, FR-30, FR-31, FR-36 · AC-67 to AC-69 · Limit: 5 per 15 min per user

**Request**

```json
{ "password": "correct horse battery" }
```

| Field | Type | Required | Validation |
|---|---|---|---|
| `password` | string | yes | 1–128 characters |

**Response** `200`. Clears `sid`

```json
{ "message": "Your account has been deleted.", "redirect": "/" }
```

| Error | Code | When |
|---|---|---|
| 401 | `WRONG_PASSWORD` | Wrong password. `fields` names it `currentPassword`, not `password` |
| 401 | `UNAUTHENTICATED` | 5th wrong password: signed out everywhere |

**Logic** (`deleteAccount`)
1. `confirmCurrentPassword`: wrong → counts toward the lockout.
2. In one transaction: `enqueueEmail` (`account_deleted`), then delete the user. Sessions, profile and reset go too.

---

### 4.16 `GET /api/account/sessions`

F0007-US-1 · FR-30, FR-37 · AC-70

**Request:** none

**Response** `200`, most recently active first. Exactly one has `current: true`

```json
{ "sessions": [{ "id": "b71d9a02-5c3e-4f0b-8a77-2e6c1f4d9b10", "ip": "127.0.0.1", "userAgent": "Mozilla/5.0 …", "rememberMe": true, "createdAt": "2026-12-23T10:00:00.000Z", "lastSeenAt": "2026-12-23T11:30:00.000Z", "current": true }] }
```

**Logic:** `listSessionsForUser` with the user ID from the session.

---

### 4.17 `DELETE /api/account/sessions/:id`

F0007-US-2 · FR-30, FR-38 · AC-71 to AC-73

**Request:** no body. `:id` in the URL is required and must be a uuid.

**Response** `200`. Clears `sid` if it was this device

```json
{ "message": "That device has been signed out.", "signedOutHere": false }
```

| Error | Code | When |
|---|---|---|
| 404 | `SESSION_NOT_FOUND` | No such session, or it belongs to someone else |

**Logic:** `deleteSessionOfUser` deletes the session only if it belongs to the user.

---

### 4.18 Background jobs

Both run in the worker process.

| Job | Runs | Does |
|---|---|---|
| Send emails (`processOutboxOnce`) · FR-6, FR-7 · AC-5, AC-6 | Every 2 seconds when idle | Sends up to 10 due emails. Wipes the payload once sent. Retries after 30 s, 1, 2 and 4 min, then marks `failed`. Never sends an expired code |
| Clean up (`cleanupOnce`) · FRD §3.1 | At start, then every 10 minutes | Deletes expired sessions, sign-ups and resets, and finished emails older than 7 days |
