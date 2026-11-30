import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import { env } from "./env";
import * as schema from "./schema";

/**
 * Longest a statement waits for a row, table or advisory lock before it
 * fails with SQLSTATE 55P03. Code that needs longer opts in with
 * `SET LOCAL lock_timeout = '...'` inside its transaction.
 */
export const DB_LOCK_TIMEOUT_MS = 10_000;

/**
 * Longest a transaction may sit idle between statements. Postgres then
 * terminates the session (SQLSTATE 25P03), which rolls the transaction back
 * and releases its locks. Network calls inside a transaction are bounded
 * well below this (Moyasar 10 s, Chatwoot 5 s).
 */
export const DB_IDLE_IN_TRANSACTION_TIMEOUT_MS = 60_000;

type DatabaseOptions = postgres.Options<Record<string, postgres.PostgresType>>;

/**
 * A database handle with its own connection pool. Every connection starts
 * with the lock and idle-in-transaction defaults above (sent as startup
 * parameters); a caller's own `connection` values win per key.
 */
export const createDatabase = (
  url: string = env.DATABASE_URL,
  options?: DatabaseOptions,
) =>
  drizzle({
    client: postgres(url, {
      ...options,
      connection: {
        lock_timeout: DB_LOCK_TIMEOUT_MS,
        idle_in_transaction_session_timeout: DB_IDLE_IN_TRANSACTION_TIMEOUT_MS,
        ...options?.connection,
      },
    }),
    schema,
    casing: "snake_case",
  });

export const db = createDatabase();
