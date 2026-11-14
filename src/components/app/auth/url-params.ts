import { ApiError } from "@/lib/api";

/**
 * Which field a sign-in/up failure belongs to. Wrong-credential errors
 * (UNAUTHORIZED — the server deliberately returns one generic message for an
 * unknown email AND a wrong password, so it can never mark the email) point at
 * the password field; email-shape failures (zod VALIDATION) and sign-up email
 * collisions (CONFLICT) point at the email field. The 2FA challenge is not an
 * error state — it opens the code field instead. Everything else (rate
 * limit, network, internal) is form-wide and marks neither input.
 */
export function authErrorField(e: unknown): "email" | "password" | null {
  if (!(e instanceof ApiError)) return null;
  if (e.code === "TWO_FA_REQUIRED") return null;
  if (e.code === "UNAUTHORIZED") return "password";
  if (e.code === "CONFLICT" || e.code === "VALIDATION") return "email";
  return null;
}

export function urlParam(key: string): string | null {
  try {
    return new URLSearchParams(window.location.search).get(key);
  } catch {
    return null;
  }
}

/** Drops consumed deep-link params (?verified / ?reset) from the address bar. */
export function cleanUrlParams(keys: string[]) {
  try {
    const sp = new URLSearchParams(window.location.search);
    let touched = false;
    for (const k of keys) {
      if (sp.has(k)) {
        sp.delete(k);
        touched = true;
      }
    }
    if (touched) {
      const qs = sp.toString();
      window.history.replaceState(null, "", window.location.pathname + (qs ? `?${qs}` : ""));
    }
  } catch {
    /* cosmetic only */
  }
}
