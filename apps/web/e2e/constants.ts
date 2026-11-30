import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const seedEmail = process.env.SEED_EMAIL ?? "me@turbostarter.dev";
const [localPart, domain] = seedEmail.split("@");

/** Verified user created by `pnpm -F @workspace/auth db:seed`. */
export const e2eUser = {
  email:
    process.env.E2E_USER_EMAIL ??
    `${localPart}+user@${domain ?? "turbostarter.dev"}`,
  password:
    process.env.E2E_USER_PASSWORD ?? process.env.SEED_PASSWORD ?? "Pa$$w0rd",
};

/** A fresh address on the seed domain (Mailpit catches all mail in tests). */
export const uniqueEmail = (label: string) =>
  `${localPart}+${label}-${Date.now().toString(36)}${Math.floor(
    Math.random() * 1e4,
  )}@${domain ?? "turbostarter.dev"}`;

/**
 * The app always prefixes the locale and defaults to Arabic. The suite pins
 * English so selectors stay readable; `locale.ar.spec.ts` covers Arabic/RTL.
 */
export const E2E_LOCALE = "en";

export const localized = (pathname: string, locale: string = E2E_LOCALE) =>
  `/${locale}${pathname === "/" ? "" : pathname}`;

export const authStatePath = path.resolve(
  __dirname,
  ".playwright/auth/user.json",
);

// Matches docker-compose.yml (MAILPIT_WEB_PORT, default 18025).
export const mailpitUrl =
  process.env.MAILPIT_URL ??
  `http://localhost:${process.env.MAILPIT_WEB_PORT ?? "18025"}`;
