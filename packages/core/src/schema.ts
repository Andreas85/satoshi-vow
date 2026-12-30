import { isEntryHash } from "./hash";
import { isHttpUrl } from "./payload";
import { isHabitTitle, TITLE_MAX_CHARS } from "./title";
import type {
  ChangeEntry,
  CompleteEntry,
  EndEntry,
  HabitEntry,
  HabitsFile,
  Network,
  Payees,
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
    throw new HabitsSchemaError(["JSON file must be a JSON object"]);
  }

  if (input.version !== "SV1") issues.push('version must be "SV1"');
  const network = parseNetwork(input.network, issues);
  const btc = parseNonEmptyString(input.btc, "btc", issues);
  const profile = parseProfile(input.profile, issues);
  const entries = parseEntries(input.entries, issues);

  if (issues.length > 0 || !network || !btc || !profile || !entries) {
    throw new HabitsSchemaError(issues.length > 0 ? issues : ["JSON file is invalid"]);
  }

  return {
    version: "SV1",
    network,
    btc,
    profile,
    entries,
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

/** UTC calendar days from `now` until `until`. Zero on the until date. Negative after. */
export function daysUntil(until: string, now: Date): number {
  const today = Date.parse(`${utcDateString(now)}T00:00:00Z`);
  const deadline = Date.parse(`${until}T00:00:00Z`);
  return Math.round((deadline - today) / 86_400_000);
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
  if (value.type === "complete") return parseComplete(value, index, issues);
  issues.push(`entries[${index}].type must be start, change, end, or complete`);
  return null;
}

function parseStart(value: Record<string, unknown>, index: number, issues: string[]): StartEntry | null {
  const before = issues.length;
  rejectUnknown(
    value,
    ["type", "title", "rule", "change_sats", "end_sats", "change_payees", "end_payees", "until"],
    `entries[${index}]`,
    issues,
  );
  const title = parseOptionalTitle(value.title, `entries[${index}].title`, issues);
  const rule = parseNonEmptyString(value.rule, `entries[${index}].rule`, issues);
  const changeSats = parseSats(value.change_sats, `entries[${index}].change_sats`, issues);
  const endSats = parseSats(value.end_sats, `entries[${index}].end_sats`, issues);
  const payees = parsePayeeFields(value, index, issues);
  const until = parseOptionalDate(value.until, `entries[${index}].until`, issues);
  if (issues.length > before || !rule || changeSats === null || endSats === null || !payees) {
    return null;
  }
  const entry: StartEntry = { type: "start", rule, change_sats: changeSats, end_sats: endSats, ...payees };
  if (title) entry.title = title;
  if (until) entry.until = until;
  return entry;
}

function parseChange(value: Record<string, unknown>, index: number, issues: string[]): ChangeEntry | null {
  const before = issues.length;
  rejectUnknown(
    value,
    ["type", "prev", "title", "rule", "change_sats", "end_sats", "change_payees", "end_payees", "until"],
    `entries[${index}]`,
    issues,
  );
  const prev = parseHash(value.prev, `entries[${index}].prev`, issues);
  const title = parseOptionalTitle(value.title, `entries[${index}].title`, issues);
  const rule = parseNonEmptyString(value.rule, `entries[${index}].rule`, issues);
  const changeSats = parseSats(value.change_sats, `entries[${index}].change_sats`, issues);
  const endSats = parseSats(value.end_sats, `entries[${index}].end_sats`, issues);
  const payees = parsePayeeFields(value, index, issues);
  const until = parseOptionalDate(value.until, `entries[${index}].until`, issues);
  if (
    issues.length > before ||
    !prev ||
    !rule ||
    changeSats === null ||
    endSats === null ||
    !payees
  ) {
    return null;
  }
  const entry: ChangeEntry = {
    type: "change",
    prev,
    rule,
    change_sats: changeSats,
    end_sats: endSats,
    ...payees,
  };
  if (title) entry.title = title;
  if (until) entry.until = until;
  return entry;
}

function parsePayeeFields(
  value: Record<string, unknown>,
  index: number,
  issues: string[],
): Pick<StartEntry, "change_payees" | "end_payees"> | null {
  const changePayees = parsePayees(value.change_payees, `entries[${index}].change_payees`, issues);
  const endPayees = parsePayees(value.end_payees, `entries[${index}].end_payees`, issues);
  if (!changePayees || !endPayees) return null;
  return { change_payees: changePayees, end_payees: endPayees };
}

function parsePayees(value: unknown, label: string, issues: string[]): Payees | null {
  if (!isRecord(value)) {
    issues.push(`${label} must be an object of payee names to Bitcoin addresses`);
    return null;
  }
  const names = Object.keys(value);
  if (names.length === 0) {
    issues.push(`${label} must name at least one payee`);
    return null;
  }
  const payees: Payees = {};
  for (const rawName of names) {
    const name = rawName.trim();
    if (!name) {
      issues.push(`${label} has an empty payee name`);
      continue;
    }
    const address = parseNonEmptyString(value[rawName], `${label}.${name}`, issues);
    if (address) payees[name] = address;
  }
  return Object.keys(payees).length > 0 ? payees : null;
}

function parseEnd(value: Record<string, unknown>, index: number, issues: string[]): EndEntry | null {
  const before = issues.length;
  rejectTitleOnClosedEntry(value, index, issues);
  rejectUnknown(value, ["type", "prev", "reason"], `entries[${index}]`, issues);
  const prev = parseHash(value.prev, `entries[${index}].prev`, issues);
  const reason = parseNonEmptyString(value.reason, `entries[${index}].reason`, issues);
  if (issues.length > before || !prev || !reason) return null;
  return { type: "end", prev, reason };
}

function parseComplete(value: Record<string, unknown>, index: number, issues: string[]): CompleteEntry | null {
  const before = issues.length;
  rejectTitleOnClosedEntry(value, index, issues);
  rejectUnknown(value, ["type", "prev", "note", "proof_url"], `entries[${index}]`, issues);
  const prev = parseHash(value.prev, `entries[${index}].prev`, issues);
  const note = parseOptionalNonEmptyString(value.note, `entries[${index}].note`, issues);
  const proofUrl = parseOptionalUrl(value.proof_url, `entries[${index}].proof_url`, issues);
  if (issues.length > before || !prev) return null;
  const entry: CompleteEntry = { type: "complete", prev };
  if (note) entry.note = note;
  if (proofUrl) entry.proof_url = proofUrl;
  return entry;
}

function parseHash(value: unknown, label: string, issues: string[]): string | null {
  if (isEntryHash(value)) return value;
  issues.push(`${label} must be a 43-character SV1 hash`);
  return null;
}

function parseDate(value: unknown, label: string, issues: string[]): string | null {
  if (typeof value === "string" && isUtcDate(value)) return value;
  issues.push(`${label} must be a real UTC date in YYYY-MM-DD form`);
  return null;
}

function parseOptionalDate(value: unknown, label: string, issues: string[]): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  return parseDate(value, label, issues) ?? undefined;
}

function parseOptionalTitle(value: unknown, label: string, issues: string[]): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") {
    issues.push(`${label} must be a string`);
    return undefined;
  }
  if (value !== value.trim()) {
    issues.push(`${label} must be trimmed`);
    return undefined;
  }
  if (!isHabitTitle(value)) {
    if (/[\n\r\u2028\u2029]/.test(value)) {
      issues.push(`${label} must not contain line breaks`);
    } else {
      issues.push(`${label} must be a trimmed plain-text string of 1 to ${TITLE_MAX_CHARS} characters`);
    }
    return undefined;
  }
  return value;
}

function rejectTitleOnClosedEntry(
  value: Record<string, unknown>,
  index: number,
  issues: string[],
): void {
  if ("title" in value) {
    issues.push(`entries[${index}].title is only allowed on start and change entries`);
  }
}

function parseOptionalNonEmptyString(value: unknown, label: string, issues: string[]): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value === "string" && value.trim().length > 0) return value;
  issues.push(`${label} must be a non-empty string`);
  return undefined;
}

function parseOptionalUrl(value: unknown, label: string, issues: string[]): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value === "string" && isHttpUrl(value)) return value;
  issues.push(`${label} must be an http or https URL`);
  return undefined;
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
    if (key === "title" && !allowed.includes("title")) continue;
    if (!allowed.includes(key)) issues.push(`${label} has unknown field "${key}"`);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
