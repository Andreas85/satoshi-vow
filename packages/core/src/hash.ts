import { createHash } from "node:crypto";
import { canonicalize } from "./jcs";

export const ENTRY_HASH_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function isEntryHash(value: unknown): value is string {
  return typeof value === "string" && ENTRY_HASH_PATTERN.test(value);
}

/**
 * Hash one habits.json entry.
 * RFC 8785 canonical JSON → UTF-8 → SHA-256 → URL-safe Base64 without padding.
 */
export function hashEntry(entry: unknown): string {
  const canonical = canonicalize(entry);
  const digest = createHash("sha256").update(canonical, "utf8").digest();
  return digest.toString("base64url");
}

export function canonicalEntryJson(entry: unknown): string {
  return canonicalize(entry);
}
