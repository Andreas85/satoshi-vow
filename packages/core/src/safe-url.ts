import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const BLOCKED_HOSTS = new Set([
  "localhost",
  "metadata.google.internal",
  "metadata.google.com",
]);

export class UnsafeUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsafeUrlError";
  }
}

export function parseHttpUrl(value: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new UnsafeUrlError("URL must be an absolute http or https URL");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new UnsafeUrlError("URL must use http or https");
  }
  if (url.username || url.password) {
    throw new UnsafeUrlError("URL must not include credentials");
  }
  if (!url.hostname) {
    throw new UnsafeUrlError("URL must include a hostname");
  }
  return url;
}

export function isLocalhostHost(host: string): boolean {
  const normalized = host.replace(/^\[|\]$/g, "").toLowerCase();
  return (
    normalized === "localhost" ||
    normalized === "127.0.0.1" ||
    normalized === "::1" ||
    normalized.endsWith(".localhost")
  );
}

export async function assertPublicOrLocalHttpUrl(value: string): Promise<URL> {
  const url = parseHttpUrl(value);
  if (isLocalhostHost(url.hostname)) return url;
  return assertPublicHttpUrl(value);
}

export async function assertPublicHttpUrl(value: string): Promise<URL> {
  const url = parseHttpUrl(value);
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (BLOCKED_HOSTS.has(host) || host.endsWith(".localhost") || host.endsWith(".local")) {
    throw new UnsafeUrlError("URL host is not allowed");
  }

  if (isIP(host)) {
    if (!isPublicIp(host)) throw new UnsafeUrlError("URL must not target a private or local address");
    return url;
  }

  const records = await lookup(host, { all: true });
  if (records.length === 0) throw new UnsafeUrlError("URL host did not resolve");
  for (const record of records) {
    if (!isPublicIp(record.address)) {
      throw new UnsafeUrlError("URL must not resolve to a private or local address");
    }
  }
  return url;
}

export function isPublicIp(address: string): boolean {
  const ip = address.toLowerCase();
  if (ip === "::1" || ip === "0.0.0.0" || ip === "::") return false;

  if (ip.startsWith("::ffff:")) {
    return isPublicIp(ip.slice("::ffff:".length));
  }

  if (isIP(ip) === 4) {
    const parts = ip.split(".").map(Number);
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a >= 224) return false;
    return true;
  }

  if (isIP(ip) === 6) {
    if (ip.startsWith("fc") || ip.startsWith("fd")) return false;
    if (ip.startsWith("fe80")) return false;
    if (ip.startsWith("ff")) return false;
    return true;
  }

  return false;
}
