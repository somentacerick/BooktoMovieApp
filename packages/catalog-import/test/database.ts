import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type pg from 'pg';

/** The parts of Supabase that the migrations rely on, for a plain Postgres. */
const SUPABASE = `
  do $$ begin
    if not exists (select from pg_roles where rolname = 'anon') then create role anon; end if;
    if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  end $$;
  create schema auth;
  create table auth.users (id uuid primary key, banned_until timestamptz);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
  grant usage on schema auth, public to anon, authenticated;`;

/** Wipes the database and builds it again from the migrations. */
export async function startOver(db: pg.Client) {
  await db.query('drop schema if exists private cascade; drop schema if exists auth cascade; drop schema public cascade; create schema public');
  await db.query(SUPABASE);
  const migrations = join(import.meta.dirname, '../../../supabase/migrations');
  for (const file of readdirSync(migrations).sort()) await db.query(readFileSync(join(migrations, file), 'utf8'));
}
