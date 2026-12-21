import { assertPublicHttpUrl, assertPublicOrLocalHttpUrl } from "@satoshi-vow/core";

const WINDOW_MS = 60_000;
const MAX_REQUESTS = 40;
const hits = new Map<string, number[]>();

export function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return request.headers.get("x-real-ip") || "unknown";
}

export function allowRequest(key: string): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((stamp) => now - stamp < WINDOW_MS);
  if (recent.length >= MAX_REQUESTS) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  return true;
}

export function allowLocalJsonUrls(): boolean {
  if (process.env.SATOSHI_VOW_ALLOW_LOCALHOST === "1") return true;
  return process.env.NODE_ENV !== "production";
}

export async function assertOptionalPublicUrl(value: string | undefined, label: string): Promise<void> {
  if (!value) return;
  try {
    await assertPublicHttpUrl(value);
  } catch (error) {
    const message = error instanceof Error ? error.message : "URL is not allowed";
    throw new Error(`${label}: ${message}`);
  }
}

export async function assertOptionalJsonUrl(value: string | undefined, label: string): Promise<void> {
  if (!value) return;
  try {
    if (allowLocalJsonUrls()) await assertPublicOrLocalHttpUrl(value);
    else await assertPublicHttpUrl(value);
  } catch (error) {
    const message = error instanceof Error ? error.message : "URL is not allowed";
    throw new Error(`${label}: ${message}`);
  }
}

export function readNetwork(value: unknown): "mainnet" | "testnet4" | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (value === "mainnet" || value === "testnet4") return value;
  throw new Error('network must be "mainnet" or "testnet4"');
}

export function readOptionalString(value: unknown, max: number): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string") throw new Error("Expected a string field");
  const trimmed = value.trim();
  if (trimmed.length > max) throw new Error("Input is too long");
  return trimmed;
}
