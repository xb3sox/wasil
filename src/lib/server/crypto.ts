import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from "node:crypto";
import { AUTH_SECRET } from "./config";
import { HttpError } from "./http";
import { logWarn } from "./logger";
import { API_ERROR_CODES } from "@/lib/types";

/**
 * Field-level encryption at rest (AES-256-GCM) for columns that must stay
 * usable as secrets but must never sit plaintext in the DB file/backups:
 * User.totpSecret, WebhookEndpoint.secret, ChannelConnection.verifyToken.
 *
 * Format: "enc1:" + base64(iv[12] || authTag[16] || ciphertext)
 * - iv is fresh per write (GCM reuse of (key, iv) is catastrophic — never cache).
 * - the auth tag is stored inline; GCM fails closed on tampering.
 * - "enc1" version prefix allows future key/algorithm rotation.
 *
 * Key derivation: scrypt(AUTH_SECRET, "wasil-field-enc-v1", 32) — derived
 * lazily on first use and cached (scryptSync costs ~50-100ms ONCE per
 * process, then every encrypt/decrypt is a cheap symmetric operation).
 *
 * Dev guard: with no AUTH_SECRET configured (dev/sandbox), encryption is
 * DISABLED — encryptField passes plaintext through unchanged and
 * decryptField is an identity, so local development without env setup never
 * breaks. Production enforces AUTH_SECRET via assertProductionConfig().
 *
 * Legacy compat: decryptField on a value without the "enc1:" prefix returns
 * it as-is, so rows written before this module existed keep working and are
 * transparently re-encrypted on their next write path.
 */

const PREFIX = "enc1:";
const IV_LEN = 12;
const TAG_LEN = 16;
const KEY_LEN = 32;
const KDF_SALT = "wasil-field-enc-v1";

/** undefined = not derived yet; null = no AUTH_SECRET (encryption off). */
let cachedKey: Buffer | null | undefined;
let warnedNoSecret = false;

function deriveKey(): Buffer | null {
  if (cachedKey !== undefined) return cachedKey;
  if (!AUTH_SECRET) {
    cachedKey = null;
    if (!warnedNoSecret) {
      warnedNoSecret = true;
      logWarn(
        "[crypto] AUTH_SECRET is not configured — field encryption DISABLED " +
          "(secrets stored as plaintext). Set AUTH_SECRET before production.",
      );
    }
    return cachedKey;
  }
  cachedKey = scryptSync(AUTH_SECRET, KDF_SALT, KEY_LEN);
  return cachedKey;
}

/**
 * Encrypts a secret field for storage. Empty strings pass through unchanged.
 * Idempotence guard: an already-"enc1:" value is returned as-is so a double
 * write (reconnect racing an update) can never double-wrap a ciphertext —
 * no legit secret can start with "enc1:" (TOTP secrets are base32, webhook
 * secrets "whsec_…", verify tokens hex).
 */
export function encryptField(plain: string): string {
  if (!plain || plain.startsWith(PREFIX)) return plain;
  const key = deriveKey();
  if (!key) return plain; // dev/no-secret mode — never break local dev
  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return PREFIX + Buffer.concat([iv, tag, ciphertext]).toString("base64");
}

/**
 * Decrypts a stored field. Values without the "enc1:" prefix are returned
 * as-is (legacy plaintext rows keep working with zero migration). Tampered/
 * corrupt ciphertext throws HttpError INTERNAL — fail closed, never return
 * attacker-controlled garbage.
 */
export function decryptField(stored: string): string {
  if (!stored || !stored.startsWith(PREFIX)) return stored; // legacy plaintext passthrough
  const key = deriveKey();
  if (!key) {
    // Encrypted value present but encryption is off (dev without AUTH_SECRET,
    // or AUTH_SECRET rotated away) — passthrough keeps dev booting; the warn
    // already fired from deriveKey().
    return stored;
  }
  try {
    const blob = Buffer.from(stored.slice(PREFIX.length), "base64");
    if (blob.length < IV_LEN + TAG_LEN + 1) throw new Error("truncated blob");
    const iv = blob.subarray(0, IV_LEN);
    const tag = blob.subarray(IV_LEN, IV_LEN + TAG_LEN);
    const ciphertext = blob.subarray(IV_LEN + TAG_LEN);
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  } catch {
    // Wrong key (secret rotated) or tampered row — never leak the blob.
    throw new HttpError(API_ERROR_CODES.INTERNAL, "تعذّر فك تشفير بيانات محفوظة", 500);
  }
}

/** SHA-256 hex digest of a field value — for indexed equality lookups (verifyToken). */
export function sha256Field(v: string): string {
  return createHash("sha256").update(v, "utf8").digest("hex");
}
