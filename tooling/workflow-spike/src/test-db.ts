import postgres from "postgres";

/** Creates (once) and returns a throwaway database next to the local dev DB. */
export async function ensureSpikeDatabase(name: string): Promise<string> {
  const base = process.env.DATABASE_URL;
  if (!base)
    throw new Error("DATABASE_URL is required (run via `pnpm with-env`)");
  const url = new URL(base);
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) {
    throw new Error("spike tests only run against a local Postgres");
  }
  const admin = postgres(base, { max: 1, onnotice: () => undefined });
  try {
    const rows = await admin`SELECT 1 FROM pg_database WHERE datname = ${name}`;
    if (rows.length === 0) await admin.unsafe(`CREATE DATABASE "${name}"`);
  } finally {
    await admin.end();
  }
  url.pathname = `/${name}`;
  return url.toString();
}

export async function dropSpikeDatabase(name: string): Promise<void> {
  const base = process.env.DATABASE_URL;
  if (!base) return;
  const admin = postgres(base, { max: 1, onnotice: () => undefined });
  try {
    await admin.unsafe(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
  } finally {
    await admin.end();
  }
}

/** Polls on the monotonic clock, so it keeps working while `Date` is faked. */
export async function waitUntil(
  check: () => boolean | Promise<boolean>,
  timeoutMs = 15_000,
): Promise<void> {
  const deadline = performance.now() + timeoutMs;
  while (!(await check())) {
    if (performance.now() > deadline) throw new Error("waitUntil timed out");
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}
