import { isEntryHash } from "./hash";

export type Sv1Payload =
  | { type: "INIT"; url: string; raw: string }
  | { type: "S" | "C" | "E" | "D"; hash: string; raw: string };

const MAX_PAYLOAD_BYTES = 80;

export function parseSv1Payload(payload: string): Sv1Payload | null {
  const bytes = new TextEncoder().encode(payload);
  if (bytes.length === 0 || bytes.length > MAX_PAYLOAD_BYTES) return null;

  if (payload.startsWith("SV1:INIT:")) {
    const url = payload.slice("SV1:INIT:".length);
    if (!isHttpUrl(url)) return null;
    return { type: "INIT", url, raw: payload };
  }

  const match = /^SV1:([SCED]):([A-Za-z0-9_-]{43})$/.exec(payload);
  if (!match) return null;
  const hash = match[2];
  if (!isEntryHash(hash)) return null;
  return { type: match[1] as "S" | "C" | "E", hash, raw: payload };
}

export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export function payloadByteLength(payload: string): number {
  return new TextEncoder().encode(payload).length;
}
