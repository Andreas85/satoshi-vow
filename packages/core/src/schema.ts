import { isEntryHash } from "./hash";
import { isHttpUrl } from "./payload";
import type {
  ChangeEntry,
  EndEntry,
  HabitEntry,
  HabitUpdate,
  HabitsFile,
  Network,
  Profile,
  StartEntry,
} from "./types";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export class HabitsSchemaError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    super(issues.join("; "));
    this.name = "HabitsSchemaError";
    this.issues = issues;
  }
}

export function parseHabitsFile(input: unknown): HabitsFile {
  const issues: string[] = [];
  if (!isRecord(input)) {
    throw new HabitsSchemaError(["habits.json must be a JSON object"]);
  }

  if (input.version !== "HP1") issues.push('version must be "HP1"');
  const network = parseNetwork(input.network, issues);
  const btc = parseNonEmptyString(input.btc, "btc", issues);
  const profile = parseProfile(input.profile, issues);
  const entries = parseEntries(input.entries, issues);
  const updates = parseUpdates(input.updates, issues);

  if (issues.length > 0 || !network || !btc || !profile || !entries || !updates) {
    throw new HabitsSchemaError(issues.length > 0 ? issues : ["habits.json is invalid"]);
  }

  return {
    version: "HP1",
    network,
    btc,
    profile,
    entries,
    updates,
  };
}

export function isNetwork(value: unknown): value is Network {
  return value === "mainnet" || value === "testnet4";
}

export function isUtcDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function utcDateString(now: Date): string {
  return now.toISOString().slice(0, 10);
}

/** True when the UTC calendar date is strictly after `until`. */
export function isUntilPast(until: string, now: Date): boolean {
  return utcDateString(now) > until;
}

function parseNetwork(value: unknown, issues: string[]): Network | null {
  if (isNetwork(value)) return value;
  issues.push('network must be "testnet4" or "mainnet"');
  return null;
}

function parseProfile(value: unknown, issues: string[]): Profile | null {
  if (!isRecord(value)) {
    issues.push("profile must be an object");
    return null;
  }
  const name = typeof value.name === "string" ? value.name : null;
  const website = typeof value.website === "string" ? value.website : null;
  if (name === null) issues.push("profile.name must be a string");
  if (website === null) issues.push("profile.website must be a string");
  if (website && !isHttpUrl(website)) issues.push("profile.website must be an http or https URL");
  if (name === null || website === null) return null;
  return { name, website };
}

function parseEntries(value: unknown, issues: string[]): HabitEntry[] | null {
  if (!Array.isArray(value)) {
    issues.push("entries must be an array");
    return null;
  }
  const entries: HabitEntry[] = [];
  value.forEach((item, index) => {
    const entry = parseEntry(item, index, issues);
    if (entry) entries.push(entry);
  });
  return entries;
}

function parseEntry(value: unknown, index: number, issues: string[]): HabitEntry | null {
  if (!isRecord(value)) {
    issues.push(`entries[${index}] must be an object`);
    return null;
  }
  if (value.type === "start") return parseStart(value, index, issues);
  if (value.type === "change") return parseChange(value, index, issues);
  if (value.type === "end") return parseEnd(value, index, issues);
  issues.push(`entries[${index}].type must be start, change, or end`);
  return null;
}

function parseStart(value: Record<string, unknown>, index: number, issues: string[]): StartEntry | null {
  const before = issues.length;
  rejectUnknown(value, ["type", "rule", "change_sats", "end_sats", "charity", "until"], `entries[${index}]`, issues);
  const rule = parseNonEmptyString(value.rule, `entries[${index}].rule`, issues);
  const changeSats = parseSats(value.change_sats, `entries[${index}].change_sats`, issues);
  const endSats = parseSats(value.end_sats, `entries[${index}].end_sats`, issues);
  const charity = parseNonEmptyString(value.charity, `entries[${index}].charity`, issues);
  const until = parseDate(value.until, `entries[${index}].until`, issues);
  if (issues.length > before || !rule || changeSats === null || endSats === null || !charity || !until) {
    return null;
  }
  return { type: "start", rule, change_sats: changeSats, end_sats: endSats, charity, until };
}

function parseChange(value: Record<string, unknown>, index: number, issues: string[]): ChangeEntry | null {
  const before = issues.length;
  rejectUnknown(
    value,
    ["type", "prev", "rule", "change_sats", "end_sats", "charity", "until"],
    `entries[${index}]`,
    issues,
  );
  const prev = parseHash(value.prev, `entries[${index}].prev`, issues);
  const rule = parseNonEmptyString(value.rule, `entries[${index}].rule`, issues);
  const changeSats = parseSats(value.change_sats, `entries[${index}].change_sats`, issues);
  const endSats = parseSats(value.end_sats, `entries[${index}].end_sats`, issues);
  const charity = parseNonEmptyString(value.charity, `entries[${index}].charity`, issues);
  const until = parseDate(value.until, `entries[${index}].until`, issues);
  if (
    issues.length > before ||
    !prev ||
    !rule ||
    changeSats === null ||
    endSats === null ||
    !charity ||
    !until
  ) {
    return null;
  }
  return {
    type: "change",
    prev,
    rule,
    change_sats: changeSats,
    end_sats: endSats,
    charity,
    until,
  };
}

function parseEnd(value: Record<string, unknown>, index: number, issues: string[]): EndEntry | null {
  const before = issues.length;
  rejectUnknown(value, ["type", "prev", "reason"], `entries[${index}]`, issues);
  const prev = parseHash(value.prev, `entries[${index}].prev`, issues);
  const reason = parseNonEmptyString(value.reason, `entries[${index}].reason`, issues);
  if (issues.length > before || !prev || !reason) return null;
  return { type: "end", prev, reason };
}

function parseUpdates(value: unknown, issues: string[]): HabitUpdate[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    issues.push("updates must be an array");
    return null;
  }
  const updates: HabitUpdate[] = [];
  value.forEach((item, index) => {
    if (!isRecord(item)) {
      issues.push(`updates[${index}] must be an object`);
      return;
    }
    const before = issues.length;
    const entryHash = parseHash(item.entry_hash, `updates[${index}].entry_hash`, issues);
    const date = parseDate(item.date, `updates[${index}].date`, issues);
    const note = typeof item.note === "string" ? item.note : null;
    const proofUrl = typeof item.proof_url === "string" ? item.proof_url : null;
    if (note === null) issues.push(`updates[${index}].note must be a string`);
    if (proofUrl === null) issues.push(`updates[${index}].proof_url must be a string`);
    if (proofUrl && !isHttpUrl(proofUrl)) {
      issues.push(`updates[${index}].proof_url must be an http or https URL`);
    }
    if (issues.length === before && entryHash && date && note !== null && proofUrl !== null) {
      updates.push({ entry_hash: entryHash, date, note, proof_url: proofUrl });
    }
  });
  return updates;
}

function parseHash(value: unknown, label: string, issues: string[]): string | null {
  if (isEntryHash(value)) return value;
  issues.push(`${label} must be a 43-character HP1 hash`);
  return null;
}

function parseDate(value: unknown, label: string, issues: string[]): string | null {
  if (typeof value === "string" && isUtcDate(value)) return value;
  issues.push(`${label} must be a real UTC date in YYYY-MM-DD form`);
  return null;
}

function parseSats(value: unknown, label: string, issues: string[]): number | null {
  if (typeof value === "number" && Number.isInteger(value) && value >= 0 && Number.isSafeInteger(value)) {
    return value;
  }
  issues.push(`${label} must be a non-negative integer number of satoshis`);
  return null;
}

function parseNonEmptyString(value: unknown, label: string, issues: string[]): string | null {
  if (typeof value === "string" && value.trim().length > 0) return value;
  issues.push(`${label} must be a non-empty string`);
  return null;
}

function rejectUnknown(
  value: Record<string, unknown>,
  allowed: string[],
  label: string,
  issues: string[],
): void {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) issues.push(`${label} has unknown field "${key}"`);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
