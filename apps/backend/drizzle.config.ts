import { config } from 'dotenv';
import { defineConfig } from 'drizzle-kit';

// drizzle-kit is a separate tool, so it must load .env itself.
// ENV_FILE lets the tests use their own database later:  ENV_FILE=.env.test npm run db:migrate
// override: true — drizzle-kit may already have read .env on its own; our file must win.
config({ path: process.env.ENV_FILE ?? '.env', override: true, quiet: true });

export default defineConfig({
  schema: './src/shared/database/schema.ts', // where our tables are described
  out: './drizzle', // where the generated SQL migration files go
  dialect: 'postgresql',
  dbCredentials: { url: process.env.DATABASE_URL! },
  strict: true, // ask before doing anything that could lose data
  verbose: true, // print the SQL it runs
});
