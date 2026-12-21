import {
  assertPublicHttpUrl,
  assertPublicOrLocalHttpUrl,
  parseHttpUrl,
  UnsafeUrlError,
} from "./safe-url";

const MAX_HABITS_BYTES = 512 * 1024;
const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 15_000;

export interface FetchHabitsOptions {
  fetchImpl?: typeof fetch;
  /** When true, reject private, local, and link-local destinations. Default true. */
  requirePublicHost?: boolean;
  /** When true, allow localhost JSON file URLs for local testing. */
  allowLocalhost?: boolean;
}

export async function fetchHabitsJson(url: string, options: FetchHabitsOptions = {}): Promise<unknown> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const requirePublicHost = options.requirePublicHost ?? true;
  const allowLocalhost = options.allowLocalhost ?? false;
  let current = url;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const parsed = requirePublicHost
      ? allowLocalhost
        ? await assertPublicOrLocalHttpUrl(current)
        : await assertPublicHttpUrl(current)
      : parseHttpUrl(current);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    let response: Response;
    try {
      response = await fetchImpl(parsed.toString(), {
        method: "GET",
        redirect: "manual",
        headers: { accept: "application/json, text/plain;q=0.8" },
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) throw new Error("JSON file redirect was missing a Location header");
      current = new URL(location, parsed).toString();
      continue;
    }

    if (!response.ok) {
      throw new Error(`Could not fetch JSON file (HTTP ${response.status})`);
    }

    const buffer = await readLimited(response, MAX_HABITS_BYTES);
    const text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new Error("JSON file URL did not return valid JSON");
    }
  }

  throw new UnsafeUrlError("JSON file URL redirected too many times");
}

async function readLimited(response: Response, maxBytes: number): Promise<Uint8Array> {
  const lengthHeader = response.headers.get("content-length");
  if (lengthHeader && Number(lengthHeader) > maxBytes) {
    throw new Error("JSON file is larger than the 512 KB limit");
  }
  if (!response.body) {
    const fallback = new Uint8Array(await response.arrayBuffer());
    if (fallback.byteLength > maxBytes) throw new Error("JSON file is larger than the 512 KB limit");
    return fallback;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Error("JSON file is larger than the 512 KB limit");
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}
