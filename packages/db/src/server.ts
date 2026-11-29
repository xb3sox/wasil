import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import { env } from "./env";
import * as schema from "./schema";

/** A database handle with its own connection pool. */
export const createDatabase = (
  url: string = env.DATABASE_URL,
  options?: postgres.Options<Record<string, postgres.PostgresType>>,
) => drizzle({ client: postgres(url, options), schema, casing: "snake_case" });

export const db = createDatabase();
