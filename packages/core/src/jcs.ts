/**
 * RFC 8785 JSON Canonicalization Scheme (JCS).
 * Object keys are sorted by UTF-16 code units. Strings and numbers use
 * ECMAScript JSON serialization. NaN, Infinity, and lone surrogates are rejected.
 */

export class CanonicalizationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CanonicalizationError";
  }
}

export function canonicalize(value: unknown): string {
  return serialize(value);
}

function serialize(value: unknown): string {
  if (value === null) return "null";

  switch (typeof value) {
    case "boolean":
      return value ? "true" : "false";
    case "number":
      return serializeNumber(value);
    case "string":
      return serializeString(value);
    case "object":
      if (Array.isArray(value)) {
        return `[${value.map((item) => serialize(item)).join(",")}]`;
      }
      return serializeObject(value as Record<string, unknown>);
    default:
      throw new CanonicalizationError(`Cannot canonicalize value of type ${typeof value}`);
  }
}

function serializeNumber(value: number): string {
  if (!Number.isFinite(value)) {
    throw new CanonicalizationError("JCS rejects NaN and Infinity");
  }
  return JSON.stringify(value);
}

function serializeString(value: string): string {
  assertNoLoneSurrogates(value);
  return JSON.stringify(value);
}

function serializeObject(value: Record<string, unknown>): string {
  const keys = Object.keys(value).sort(compareUtf16);
  const parts: string[] = [];
  for (const key of keys) {
    const child = value[key];
    if (child === undefined) continue;
    parts.push(`${serializeString(key)}:${serialize(child)}`);
  }
  return `{${parts.join(",")}}`;
}

/** UTF-16 code-unit order, matching RFC 8785 and ECMAScript string comparison. */
export function compareUtf16(a: string, b: string): number {
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const ca = a.charCodeAt(i);
    const cb = b.charCodeAt(i);
    if (ca !== cb) return ca - cb;
  }
  return a.length - b.length;
}

function assertNoLoneSurrogates(value: string): void {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) {
        throw new CanonicalizationError("JCS rejects lone surrogate code units");
      }
      i++;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      throw new CanonicalizationError("JCS rejects lone surrogate code units");
    }
  }
}
