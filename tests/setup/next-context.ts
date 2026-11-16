import { AsyncLocalStorage } from "node:async_hooks";
import { vi } from "vitest";

/**
 * Request-scope shim for next/headers + next/server `after()`.
 *
 * Why: the suite invokes route handlers as direct function calls (no HTTP
 * server, no Next runtime). Next's `headers()`/`cookies()`/`after()` all
 * throw outside a real request scope ("after was called outside a request
 * scope" — verified against next ^16.1.1), so this setup file mocks them at
 * the module boundary. Auth/guard code paths that matter to the suite
 * (cookie session → cookies(), active-org → headers()) then behave exactly
 * as in production, while tests provide the scope explicitly.
 *
 * Mocks registered in a setup file apply to every test file (vitest global
 * mocks); workers share one ALS instance via globalThis because the hoisted
 * vi.mock factories must not capture module-level bindings.
 */

export interface RequestScope {
  headers: Map<string, string>;
  cookies: Map<string, string>;
}

type Als = AsyncLocalStorage<RequestScope>;
type AfterCallback = () => Promise<void>;

const g = globalThis as unknown as {
  __wasilRequestAls?: Als;
  __wasilAfterCallbacks?: AfterCallback[];
};

g.__wasilRequestAls ??= new AsyncLocalStorage<RequestScope>();
g.__wasilAfterCallbacks ??= [];

export const requestAls: Als = g.__wasilRequestAls;

export function afterCallbacks(): AfterCallback[] {
  return g.__wasilAfterCallbacks ?? [];
}

/**
 * Runs `fn` inside a fake Next request scope whose `headers()`/`cookies()`
 * come from the given records (header names lowercased, like the platform).
 *
 * ISSUE-013: session auth is cookie-only (bearer fallback removed, D30), so
 * the mocked cookie jar is seeded by parsing the scope's `cookie` request
 * header — exactly how production Next builds the jar. Tests authenticate
 * with `cookie: wasil_session=<token>` instead of a bearer header.
 */
export function withRequestScope<T>(headers: Record<string, string>, fn: () => Promise<T>): Promise<T> {
  const map = new Map<string, string>(
    Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]),
  );
  const cookies = new Map<string, string>();
  const rawCookie = map.get("cookie");
  if (rawCookie) {
    for (const part of rawCookie.split(";")) {
      const idx = part.indexOf("=");
      if (idx > 0) cookies.set(part.slice(0, idx).trim(), part.slice(idx + 1).trim());
    }
  }
  return requestAls.run({ headers: map, cookies }, fn);
}

/** Drains callbacks registered via the mocked `after()` (WhatsApp webhook). */
export async function drainAfterCallbacks(): Promise<void> {
  const cbs = afterCallbacks().splice(0);
  for (const cb of cbs) await cb();
}

vi.mock("next/headers", () => {
  type AlsRef = AsyncLocalStorage<{ headers: Map<string, string>; cookies: Map<string, string> }>;
  const als = (globalThis as unknown as { __wasilRequestAls?: AlsRef }).__wasilRequestAls;
  if (!als) throw new Error("[tests] request ALS not initialized — setup/next-context.ts must load first");

  const missing = () =>
    new Error(
      "[tests] next/headers called outside a test request scope — wrap the handler invocation with withRequestScope() (tests/integration/helpers.ts)",
    );

  return {
    headers: async () => {
      const store = als.getStore();
      if (!store) throw missing();
      const map = store.headers;
      return {
        get: (name: string) => map.get(name.toLowerCase()) ?? null,
        has: (name: string) => map.has(name.toLowerCase()),
      };
    },
    cookies: async () => {
      const store = als.getStore();
      if (!store) throw missing();
      const jar = store.cookies;
      return {
        get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) as string } : undefined),
        set: (name: string, value: string) => {
          jar.set(name, value);
        },
        delete: (name: string) => {
          jar.delete(name);
        },
      };
    },
  };
});

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return {
    ...actual,
    // Defer like the real after(), but inside the test process: callbacks
    // are collected and drained explicitly via drainAfterCallbacks().
    after: (cb: AfterCallback) => {
      (globalThis as unknown as { __wasilAfterCallbacks?: AfterCallback[] }).__wasilAfterCallbacks?.push(cb);
    },
  };
});
