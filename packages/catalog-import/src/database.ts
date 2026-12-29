import pg from 'pg';
import { fetchJson, RateLimiter } from './http.ts';

export interface Database {
  query(sql: string, parameters?: unknown[]): Promise<Record<string, unknown>[]>;
  close(): Promise<void>;
}

/** A normal Postgres connection. */
export async function connectPostgres(url: string): Promise<Database> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  return {
    query: async (sql, parameters) => (await client.query(sql, parameters)).rows,
    close: () => client.end(),
  };
}

/**
 * Supabase's Management API, for places that can only make web requests, such as
 * Claude's cloud container. There the access token is added on the way out, so
 * SUPABASE_ACCESS_TOKEN can stay empty.
 */
export function connectSupabase(projectRef: string, token?: string): Database {
  const limiter = new RateLimiter(1);
  const url = `https://api.supabase.com/v1/projects/${projectRef}/database/query`;
  return {
    query: (query, parameters) =>
      fetchJson(
        url,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
          body: JSON.stringify({ query, parameters, disable_statement_timeout: true }),
        },
        limiter,
      ),
    close: async () => {},
  };
}
