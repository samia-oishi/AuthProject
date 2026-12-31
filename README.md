# AuthProject

An email-and-password account system. A visitor signs up, types a 6-digit code sent to their email, and gets a verified
account.

## Status

The project is one feature, **F0001 Auth**, built in three user stories.

| Story | What it adds | In this version |
|---|---|---|
| `F0001-US-1` | A visitor can sign up | ✅ Yes |
| `F0001-US-2` | A user can sign in and out | Not yet |
| `F0001-US-3` | A user can view and update their profile | Not yet |

Until `F0001-US-2` is added, the **Sign in** links lead to the "Page not found" page. That page is also where you land
after typing the right code.

**What works now**

- The sign-up form, with the same field rules in the browser and in the API
- A 6-digit code by email. It works for 10 minutes and allows 5 tries
- The account and profile, created only after the right code
- An email worker that tries again if the mail server is down
- Security: hashed passwords and codes, an Origin check, CSRF protection and rate limits
- The home page, header, footer and error pages

## Built with

| Part | Tools |
|---|---|
| Website | Next.js, React, Tailwind CSS, shadcn/ui, React Query, React Hook Form |
| API | Express, TypeScript, zod, Drizzle ORM |
| Database | PostgreSQL 16 |
| Email in development | Mailpit, a pretend inbox |
| Tests | Playwright |
| Monorepo | npm workspaces, Turborepo |

## What is in the project

```
AuthProject/
├── apps/
│   ├── backend/                    the API
│   │   ├── docs/                   what to build: FRD, TDD and issues
│   │   ├── drizzle/                database migrations
│   │   ├── scripts/api.sh          short commands for trying the API by hand
│   │   └── src/
│   │       ├── app.ts              the checks every request goes through
│   │       ├── routes.ts           sends each address to the right story
│   │       ├── server.ts           starts the API
│   │       ├── worker.ts           sends the waiting emails
│   │       ├── config/             settings from .env
│   │       ├── data/               database tables and connection
│   │       ├── middleware/         session, CSRF, rate limits, validation, errors
│   │       ├── utils/              passwords, cookies, emails
│   │       └── modules/auth/       one folder for each user story
│   └── frontend/                   the website
│       ├── app/                    the pages: app/signup/page.tsx is /signup
│       ├── components/             header, footer, and shadcn parts in ui/
│       ├── modules/auth/           one folder for each user story
│       ├── providers/              wraps the whole website
│       └── shared/                 form fields, sending requests, tools
└── packages/
    ├── schema-types/               rules and types shared by the website and the API
    └── test-utils/                 helpers for the tests
```

**How a request travels**

- Website: component → handler → service → api
- API: routes → middleware → controller → service → database

The browser only talks to the website. The website passes everything that starts with `/api` on to the API.

## Set up

You need [Node.js](https://nodejs.org) 24 and [Docker](https://www.docker.com). Type every command in the project folder.

**1. Install the packages**

```bash
npm install
```

**2. Start the database and Mailpit**

```bash
docker compose up -d
```

**3. Create your settings file**

```bash
cp apps/backend/.env.example apps/backend/.env
```

Run the next command **twice**. Put one result after `CSRF_HMAC_KEY=` and the other after `OTP_PEPPER=` in
`apps/backend/.env`.

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

The `.env` file holds secrets, so git ignores it. Never commit it.

**4. Create the database tables**

```bash
npm run db:migrate -w backend
```

## Run

```bash
npm run dev
```

This starts the website, the API and the email worker together. Stop them with <kbd>Ctrl</kbd>+<kbd>C</kbd>.

| What | Address |
|---|---|
| Website | http://localhost:3000 |
| API health check | http://localhost:4000/api/health |
| Mailpit (the emails) | http://localhost:8025 |

**Try it:** open http://localhost:3000/signup, fill in the form, and read the code in Mailpit.

Use Chrome or Firefox. Safari refuses the secure cookies on `http://localhost`, unless you set `COOKIE_SECURE=false` in
`apps/backend/.env`.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Starts everything |
| `npm run dev:backend` | Starts only the API and the email worker |
| `npm run dev:frontend` | Starts only the website |
| `npm run build` | Makes the production version of the website |
| `npm run check-types` | Checks the TypeScript types |
| `npm run lint` | Checks the website's code style |
| `npm test` | Runs all tests (see [Tests](#tests)) |
| `npm run db:generate -w backend` | Writes a migration after you change `apps/backend/src/data/schema.ts` |
| `npm run db:migrate -w backend` | Applies the migrations to the database |
| `npm run db:studio -w backend` | Opens a page where you can look in the database |
| `docker compose stop` | Stops the database and Mailpit |

## API

| Method and address | You send | You get |
|---|---|---|
| `GET /api/health` | nothing | `200` when the API and the database work |
| `GET /api/auth/session` | nothing | `401` for a guest, or who is signed in |
| `POST /api/auth/signup` | `email`, `password`, `username`, `bio` (optional) | `201`, a cookie, and an email with a code |
| `POST /api/auth/verify-email` | `code` | `200`: the account now exists |

Every error has the same shape: `{ "error": { "code": "...", "message": "..." } }`. The full description is in
[`tdd.md`](apps/backend/docs/tdd.md).

## Tests

| Type | Test numbers | What it does |
|---|---|---|
| API | `F0001-TC-1xxx` | Sends real requests to the API |
| Integration | `F0001-TC-2xxx` | Runs the services and checks the database |
| E2E | `F0001-TC-3xxx` | Clicks through the website in Chromium and Firefox |

Every test name also has the acceptance criterion it checks, such as `F0001-AC-10`. The tests are in the `tests/` folder
of each story.

**Set up the tests (once)**

1. Create the test database:

   ```bash
   docker exec authproject-db createdb -U authproject authproject_test
   ```

2. Copy your settings to a test version:

   ```bash
   cp apps/backend/.env apps/backend/.env.test
   ```

   Then change these lines in `apps/backend/.env.test`:

   ```dotenv
   NODE_ENV=test
   PORT=4100
   DATABASE_URL=postgres://authproject:authproject@localhost:5433/authproject_test
   FRONTEND_ORIGIN=http://localhost:3100
   RATE_LIMIT_MULTIPLIER=100
   RUN_WORKER_IN_PROCESS=true
   ```

   Keep the `SMTP_` lines as they are in `.env.example`, so test emails go to Mailpit and never to real people.

3. Create the tables in the test database:

   ```bash
   ENV_FILE=.env.test npm run db:migrate -w backend
   ```

4. Download the test browsers:

   ```bash
   npx playwright install chromium firefox
   ```

**Run the tests** (Docker must be running; the test servers start by themselves)

| Command | What it runs |
|---|---|
| `npm test` | Everything |
| `npm run test:api -w backend` | Only the API tests |
| `npm run test:integration -w backend` | Only the integration tests |
| `npm test -w frontend` | Only the E2E tests |
| `npm run test:ui -w frontend` | The E2E tests in a window where you can watch them |
| `npm test -w backend -- --grep TC-1007` | One test, by its number |

Two tests are skipped on purpose. `TC-1009` needs sign-in, which comes with `F0001-US-2`. `TC-2003` turns the mail
server off, so it only runs when you ask for it:

```bash
MAIL_OUTAGE=1 npm test -w backend -- --grep TC-2003
```

## Problems?

| You see | Do this |
|---|---|
| `.env is missing something or has a wrong value` | Compare your `.env` with `.env.example` |
| `ECONNREFUSED` with port 5433 | Start Docker: `docker compose up -d` |
| `relation "users" does not exist` | `npm run db:migrate -w backend` |
| `EADDRINUSE` | The project is already running in another terminal. Stop that one |
| No code email | Look in Mailpit: http://localhost:8025 |

## Documents

- [`frd.md`](apps/backend/docs/frd.md): what the project must do
- [`tdd.md`](apps/backend/docs/tdd.md): how the API and the database work
- [`issues.md`](apps/backend/docs/issues.md): the tickets
