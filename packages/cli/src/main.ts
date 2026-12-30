#!/usr/bin/env node
/**
 * Satoshi Vow CLI — strictly read-only.
 * This program never accepts, stores, or uses private keys, seeds, or wallet secrets.
 */

import { readFile } from "node:fs/promises";
import {
  formatPayees,
  habitDisplayTitle,
  hashEntry,
  isNetwork,
  parseHabitsFile,
  verifyHabits,
} from "@satoshi-vow/core";
import type { Network, Payees } from "@satoshi-vow/core";

async function main(argv: string[]): Promise<number> {
  const [command, ...rest] = argv;
  if (!command || command === "help" || command === "--help" || command === "-h") {
    printHelp();
    return 0;
  }

  if (command === "hash") return hashCommand(rest);
  if (command === "verify") return verifyCommand(rest);

  console.error(`Unknown command: ${command}`);
  printHelp();
  return 1;
}

async function hashCommand(args: string[]): Promise<number> {
  const file = args.find((arg) => !arg.startsWith("-"));
  if (!file) {
    console.error("Usage: npm run cli -- hash <file>");
    return 1;
  }

  const raw = await readFile(file, "utf8");
  const parsed = JSON.parse(raw) as unknown;

  if (isHabitsDocument(parsed)) {
    const habits = parseHabitsFile(parsed);
    const rows = habits.entries.map((entry, index) => ({
      index,
      type: entry.type,
      title: entry.type === "start" || entry.type === "change" ? (entry.title ?? null) : null,
      hash: hashEntry(entry),
    }));
    if (args.includes("--json")) {
      console.log(JSON.stringify(rows, null, 2));
    } else {
      for (const row of rows) {
        const title = row.title ? `\t${row.title}` : "";
        console.log(`${row.index}\t${row.type}\t${row.hash}${title}`);
      }
    }
    return 0;
  }

  if (Array.isArray(parsed)) {
    const rows = parsed.map((entry, index) => ({ index, hash: hashEntry(entry) }));
    console.log(args.includes("--json") ? JSON.stringify(rows, null, 2) : rows.map((row) => `${row.index}\t${row.hash}`).join("\n"));
    return 0;
  }

  const hash = hashEntry(parsed);
  console.log(args.includes("--json") ? JSON.stringify({ hash }) : hash);
  return 0;
}

async function verifyCommand(args: string[]): Promise<number> {
  const flags = parseFlags(args);
  if (flags.help) {
    printHelp();
    return 0;
  }

  let habitsJson: unknown;
  if (flags.file) {
    habitsJson = JSON.parse(await readFile(flags.file, "utf8")) as unknown;
  }

  if (!flags.url && !flags.address && habitsJson === undefined) {
    console.error("Provide --url, --address, or --file.");
    return 1;
  }

  const result = await verifyHabits({
    url: flags.url,
    address: flags.address,
    network: flags.network,
    customEsploraUrl: flags.esplora,
    habitsJson,
    allowLocalhost: true,
  });

  if (flags.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    printResult(result);
  }

  if (result.errors.length > 0) return 1;
  if (result.looseEnds.length > 0) return 2;
  return 0;
}

function printResult(result: Awaited<ReturnType<typeof verifyHabits>>): void {
  console.log(`Satoshi Vow SV1 verification`);
  console.log(`Network: ${result.network}`);
  console.log(`Address: ${result.address || "(unknown)"}`);
  if (result.sourceUrl) console.log(`JSON file: ${result.sourceUrl}`);
  if (result.profile) console.log(`Profile: ${result.profile.name}`);
  console.log(`Transactions scanned: ${result.transactionCount}`);
  console.log("");

  if (result.errors.length > 0) {
    console.log("Errors:");
    for (const error of result.errors) console.log(`- ${error}`);
    console.log("");
  }

  if (result.habits.length > 0) {
    console.log("Habits:");
    for (const habit of result.habits) {
      console.log(`- [${habit.status}] ${habitDisplayTitle(habit.title, habit.rule)}`);
      console.log(`  ${habit.rule}`);
      const remaining =
        habit.status === "Active" && habit.daysRemaining !== null
          ? ` · ${habit.daysRemaining} day${habit.daysRemaining === 1 ? "" : "s"} remaining`
          : "";
      console.log(
        `  ${habit.until ? `until ${habit.until}${remaining} · ` : ""}change ${habit.changeSats} sats · end ${habit.endSats} sats`,
      );
      console.log(`  change payees ${formatPayeeMap(habit.changePayees)}`);
      console.log(`  end payees ${formatPayeeMap(habit.endPayees)}`);
      if (habit.reason) console.log(`  ended: ${habit.reason}`);
      if (habit.completeNote) console.log(`  completed: ${habit.completeNote}`);
      if (habit.proofUrl) console.log(`  proof: ${habit.proofUrl}`);
    }
    console.log("");
  }

  if (result.unanchoredDrafts.length > 0) {
    console.log("Unanchored drafts:");
    for (const draft of result.unanchoredDrafts) {
      const label =
        draft.entry.type === "start" || draft.entry.type === "change"
          ? habitDisplayTitle(draft.entry.title, draft.entry.rule)
          : draft.entry.type === "end"
            ? draft.entry.reason
            : draft.entry.note || "Completed";
      console.log(`- ${draft.entry.type} ${draft.hash} ${label}`);
    }
    console.log("");
  }

  if (result.looseEnds.length > 0) {
    console.log("Loose ends:");
    for (const loose of result.looseEnds) {
      console.log(`- ${loose.kind}`);
      console.log(`  ${loose.action} ${loose.hash}`);
      console.log(`  tx ${loose.txid}`);
      console.log(`  ${loose.detail}`);
    }
    console.log("");
  }

  if (result.warnings.length > 0) {
    console.log("Warnings:");
    for (const warning of result.warnings) console.log(`- ${warning}`);
  }
}

function parseFlags(args: string[]): {
  url?: string;
  address?: string;
  file?: string;
  network?: Network;
  esplora?: string;
  json: boolean;
  help: boolean;
} {
  const flags: {
    url?: string;
    address?: string;
    file?: string;
    network?: Network;
    esplora?: string;
    json: boolean;
    help: boolean;
  } = { json: false, help: false };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    const next = () => {
      const value = args[++i];
      if (!value) throw new Error(`Missing value for ${arg}`);
      return value;
    };
    if (arg === "--help" || arg === "-h") flags.help = true;
    else if (arg === "--json") flags.json = true;
    else if (arg === "--url") flags.url = next();
    else if (arg === "--address") flags.address = next();
    else if (arg === "--file") flags.file = next();
    else if (arg === "--esplora") flags.esplora = next();
    else if (arg === "--network") {
      const network = next();
      if (!isNetwork(network)) throw new Error('network must be "mainnet" or "testnet4"');
      flags.network = network;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return flags;
}

function isHabitsDocument(value: unknown): boolean {
  return typeof value === "object" && value !== null && !Array.isArray(value) && "entries" in value;
}

function printHelp(): void {
  console.log(`Satoshi Vow verifier CLI (read-only)

This tool never handles private keys, signing, or wallet secrets.

Usage:
  npm run cli -- hash <file> [--json]
  npm run cli -- verify --url <JSON file URL> [--network mainnet|testnet4] [--esplora <url>] [--json]
  npm run cli -- verify --address <bitcoin address> [--network mainnet|testnet4] [--esplora <url>] [--json]
  npm run cli -- verify --file <JSON file> [--network mainnet|testnet4] [--esplora <url>] [--json]

hash
  Hash a single entry, an array of entries, or every entry in a JSON file.
  Output hashes are 43-character URL-safe Base64 SHA-256 digests of RFC 8785 canonical JSON.

verify
  Fetch public chain data and report Active, Completed, Failed, Ended, drafts, and on-chain mismatches.
`);
}

function formatPayeeMap(payees: Payees): string {
  return formatPayees(payees);
}

main(process.argv.slice(2))
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
