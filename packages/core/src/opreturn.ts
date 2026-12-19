import type { ChainTransaction, ChainVout } from "./types";

const OP_RETURN = 0x6a;
const MAX_HP1_PAYLOAD_BYTES = 80;

export function extractOpReturnPayloads(tx: ChainTransaction): string[] {
  const payloads: string[] = [];
  for (const output of tx.vout ?? []) {
    const payload = decodeOutputPayload(output);
    if (payload !== null) payloads.push(payload);
  }
  return payloads;
}

export function decodeOutputPayload(output: ChainVout): string | null {
  const bytes = decodeOpReturnBytes(output);
  if (!bytes) return null;
  if (bytes.length === 0 || bytes.length > MAX_HP1_PAYLOAD_BYTES) return null;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

function decodeOpReturnBytes(output: ChainVout): Uint8Array | null {
  if (output.scriptpubkey) {
    const decoded = decodeOpReturnHex(output.scriptpubkey);
    if (decoded) return decoded;
  }
  if (output.scriptpubkey_type && output.scriptpubkey_type !== "op_return") {
    return null;
  }
  if (output.scriptpubkey_asm) {
    return decodeOpReturnAsm(output.scriptpubkey_asm);
  }
  return null;
}

export function decodeOpReturnHex(scriptHex: string): Uint8Array | null {
  if (!/^[0-9a-fA-F]*$/.test(scriptHex) || scriptHex.length % 2 !== 0) return null;
  const buf = hexToBytes(scriptHex);
  if (buf.length < 1 || buf[0] !== OP_RETURN) return null;

  const chunks: Uint8Array[] = [];
  let i = 1;
  while (i < buf.length) {
    const op = buf[i++];
    let len = 0;
    if (op >= 0x01 && op <= 0x4b) {
      len = op;
    } else if (op === 0x4c) {
      if (i >= buf.length) return null;
      len = buf[i++];
    } else if (op === 0x4d) {
      if (i + 1 >= buf.length) return null;
      len = buf[i] | (buf[i + 1] << 8);
      i += 2;
    } else if (op === 0x4e) {
      if (i + 3 >= buf.length) return null;
      len = buf[i] | (buf[i + 1] << 8) | (buf[i + 2] << 16) | (buf[i + 3] << 24);
      i += 4;
    } else if (op === 0x00) {
      chunks.push(new Uint8Array());
      continue;
    } else {
      return null;
    }
    if (i + len > buf.length) return null;
    chunks.push(buf.subarray(i, i + len));
    i += len;
  }

  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

function decodeOpReturnAsm(asm: string): Uint8Array | null {
  const parts = asm.trim().split(/\s+/);
  if (parts[0] !== "OP_RETURN") return null;
  const chunks: Uint8Array[] = [];
  for (let i = 1; i < parts.length; i++) {
    const part = parts[i];
    if (part.startsWith("OP_PUSHBYTES_") || part === "OP_PUSHDATA1" || part === "OP_PUSHDATA2" || part === "OP_PUSHDATA4") {
      continue;
    }
    if (/^[0-9a-fA-F]+$/.test(part) && part.length % 2 === 0) {
      chunks.push(hexToBytes(part));
    }
  }
  if (chunks.length === 0) return null;
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

/** Build a standard OP_RETURN script hex for tests and the interactive demo. */
export function opReturnScriptHex(payload: string): string {
  const data = new TextEncoder().encode(payload);
  if (data.length > 75) {
    throw new Error("Demo payloads must fit in a single push");
  }
  const hex = Array.from(data, (b) => b.toString(16).padStart(2, "0")).join("");
  return `6a${data.length.toString(16).padStart(2, "0")}${hex}`;
}
