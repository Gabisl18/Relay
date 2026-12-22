import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";

// Supabase creates these parts itself. This is a small copy, so the real
// migrations can run in an in-memory Postgres with no account and no Docker.
const SUPABASE_PARTS = `
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create schema storage;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as
  $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
grant usage on schema public, auth, storage to anon, authenticated, service_role;
grant select, insert, update, delete on storage.objects to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`;

export async function openDatabase() {
  const db = new PGlite();
  await db.exec(SUPABASE_PARTS);
  const folder = new URL("../supabase/migrations/", import.meta.url);
  for (const file of readdirSync(folder).sort()) await db.exec(readFileSync(new URL(file, folder), "utf8"));
  await db.exec(readFileSync(new URL("../supabase/seed.sql", import.meta.url), "utf8"));

  /** Runs one command the way Supabase would for this visitor. */
  async function as(role: "anon" | "authenticated" | "service_role", userId: string | null, sql: string, params: unknown[] = []) {
    return db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [userId ?? ""]);
      await tx.exec(`set local role ${role}`);
      return (await tx.query<Record<string, any>>(sql, params)).rows;
    });
  }
  async function addUser(name: string) {
    const { rows } = await db.query<{ id: string }>(
      "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
      [`${name}@example.com`, { full_name: name }]);
    return rows[0].id;
  }
  return { db, as, addUser };
}
