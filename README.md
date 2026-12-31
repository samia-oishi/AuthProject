# AuthProject

An email-and-password account system: sign up with an emailed code, sign in and out, and a profile.

It is a monorepo (one repository holding several projects), run with Turborepo:

- [`apps/backend`](apps/backend): the API (Express, PostgreSQL)
- [`apps/frontend`](apps/frontend): the website (Next.js)
- [`packages/schema-types`](packages/schema-types): rules and types shared by both

## Documents

- [`frd.md`](apps/backend/docs/frd.md): what the project must do
- [`tdd.md`](apps/backend/docs/tdd.md): how the API and the database work
- [`issues.md`](apps/backend/docs/issues.md): the tickets
