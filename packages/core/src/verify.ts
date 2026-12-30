import {
  compareTransactions,
  EsploraChainProvider,
  paidToAddress,
  transactionSpendsAddress,
} from "./chain";
import { fetchHabitsJson } from "./fetch-habits";
import { hashEntry } from "./hash";
import { extractOpReturnPayloads } from "./opreturn";
import { parseSv1Payload } from "./payload";
import { changePayees, endPayees, formatPayees, payeeAddresses } from "./payees";
import { daysUntil, isUntilPast, parseHabitsFile, utcDateString } from "./schema";
import type {
  AnchoredAction,
  ChainProvider,
  ChainTransaction,
  ChangeEntry,
  EndEntry,
  HabitEntry,
  HabitStatus,
  HabitsFile,
  InitRecord,
  LooseEnd,
  Network,
  PaymentCheck,
  StartEntry,
  VerifiedEntry,
  VerifiedHabit,
  VerificationResult,
  VerifyOptions,
} from "./types";

interface IndexedEntry {
  index: number;
  hash: string;
  entry: HabitEntry;
}

interface SeenAction extends AnchoredAction {
  tx: ChainTransaction;
}

export async function verifyHabits(options: VerifyOptions): Promise<VerificationResult> {
  const now = options.now ?? new Date();
  const checkedAt = now.toISOString();
  const warnings: string[] = [];
  const errors: string[] = [];
  const ignoredPayloads: VerificationResult["ignoredPayloads"] = [];

  const requestedNetwork = options.network ?? "mainnet";
  let habitsJson = options.habitsJson;
  let sourceUrl = options.url ?? null;
  let init: InitRecord | null = null;
  let address = options.address?.trim() || "";
  let transactions = options.transactions ?? null;

  const provider =
    options.chainProvider ??
    new EsploraChainProvider({
      network: requestedNetwork,
      baseUrl: options.customEsploraUrl,
      fetchImpl: options.fetchImpl,
    });

  try {
    if (habitsJson === undefined && !sourceUrl && address) {
      transactions = transactions ?? (await provider.getAddressTransactions(address));
      init = findLatestInit(transactions, address, ignoredPayloads);
      if (!init) {
        errors.push("No valid SV1:INIT URL was found for this address.");
        return emptyResult({
          network: requestedNetwork,
          address,
          sourceUrl,
          init,
          warnings,
          errors,
          ignoredPayloads,
          checkedAt,
          transactionCount: transactions.length,
        });
      }
      sourceUrl = init.url;
    }

    if (habitsJson === undefined) {
      if (!sourceUrl) {
        errors.push("Provide a JSON file URL, a Bitcoin address, or a JSON document.");
        return emptyResult({
          network: requestedNetwork,
          address,
          sourceUrl,
          init,
          warnings,
          errors,
          ignoredPayloads,
          checkedAt,
          transactionCount: transactions?.length ?? 0,
        });
      }
      habitsJson = await fetchHabitsJson(sourceUrl, {
        fetchImpl: options.fetchImpl,
        requirePublicHost: options.fetchImpl ? false : true,
        allowLocalhost: options.allowLocalhost,
      });
    }

    const habits = parseHabitsFile(habitsJson);
    if (options.network && options.network !== habits.network) {
      warnings.push(
        `Requested network ${options.network} differs from JSON file network ${habits.network}. Using ${habits.network}.`,
      );
    }
    if (address && address !== habits.btc) {
      errors.push("The lookup address does not match JSON file btc.");
    }
    address = habits.btc;

    if (!transactions) {
      const chain =
        options.chainProvider ??
        new EsploraChainProvider({
          network: habits.network,
          baseUrl: options.customEsploraUrl,
          fetchImpl: options.fetchImpl,
        });
      transactions = await chain.getAddressTransactions(address);
    }

    if (!init) {
      init = findLatestInit(transactions, address, ignoredPayloads);
      if (sourceUrl && init && init.url !== sourceUrl) {
        warnings.push(`Latest SV1:INIT URL is ${init.url}, which differs from the verified URL.`);
      }
    }

    return verifyLoaded({
      habits,
      transactions,
      sourceUrl,
      init,
      now,
      checkedAt,
      warnings,
      errors,
      ignoredPayloads,
    });
  } catch (error) {
    errors.push(error instanceof Error ? error.message : String(error));
    return emptyResult({
      network: requestedNetwork,
      address,
      sourceUrl,
      init,
      warnings,
      errors,
      ignoredPayloads,
      checkedAt,
      transactionCount: transactions?.length ?? 0,
    });
  }
}

function verifyLoaded(args: {
  habits: HabitsFile;
  transactions: ChainTransaction[];
  sourceUrl: string | null;
  init: InitRecord | null;
  now: Date;
  checkedAt: string;
  warnings: string[];
  errors: string[];
  ignoredPayloads: VerificationResult["ignoredPayloads"];
}): VerificationResult {
  const { habits, now } = args;
  const indexed = habits.entries.map((entry, index) => ({
    index,
    entry,
    hash: hashEntry(entry),
  }));
  const byHash = new Map<string, IndexedEntry>();
  for (const item of indexed) {
    if (byHash.has(item.hash)) {
      args.warnings.push(`Duplicate entry hash ${item.hash} in the JSON file.`);
    } else {
      byHash.set(item.hash, item);
    }
  }

  const ordered = [...args.transactions].sort(compareTransactions);
  const actions = collectActions(ordered, habits.btc, args.ignoredPayloads);
  const firstAnchor = new Map<string, SeenAction>();
  for (const action of actions) {
    const key = `${action.kind}:${action.hash}`;
    if (!firstAnchor.has(key)) firstAnchor.set(key, action);
  }

  const looseEnds: LooseEnd[] = [];

  for (const action of firstAnchor.values()) {
    const fileEntry = byHash.get(action.hash);
    if (!fileEntry) {
      looseEnds.push({
        kind: "Loose end (missing from file)",
        hash: action.hash,
        action: action.kind,
        txid: action.txid,
        detail: `On-chain ${action.kind} hash is missing from the JSON file.`,
        requiredSats: null,
        paidSats: null,
        payee: null,
      });
      continue;
    }
    if (!actionMatchesEntry(action.kind, fileEntry.entry)) {
      args.warnings.push(
        `On-chain ${action.kind} hash ${action.hash} does not match the ${fileEntry.entry.type} entry in the JSON file.`,
      );
      continue;
    }

    if (action.kind === "C" || action.kind === "E") {
      const payment = paymentForAction(action, fileEntry, byHash);
      if (!payment.ok) {
        looseEnds.push({
          kind: "Loose end (unpaid or underpaid penalty)",
          hash: action.hash,
          action: action.kind,
          txid: action.txid,
          detail: paymentDetail(action.kind, payment),
          requiredSats: payment.requiredSats,
          paidSats: payment.paidSats,
          payee: payment.payee,
        });
      }
    }
  }

  const verifiedEntries = new Map<string, VerifiedEntry>();
  for (const item of indexed) {
    const kind = entryKind(item.entry);
    const anchor = firstAnchor.get(`${kind}:${item.hash}`) ?? null;
    const anchored = Boolean(anchor && actionMatchesEntry(kind, item.entry));
    let payment: PaymentCheck | null = null;
    if (anchored && anchor && (item.entry.type === "change" || item.entry.type === "end")) {
      payment = paymentForAction(anchor, item, byHash);
    }
    verifiedEntries.set(item.hash, {
      index: item.index,
      hash: item.hash,
      entry: item.entry,
      anchored,
      anchor: anchored && anchor ? stripTx(anchor) : null,
      payment,
      status: anchored ? "Recorded" : "Unanchored draft",
    });
  }

  const habitsOut = buildHabits(indexed, verifiedEntries, now, args.warnings);
  const claimed = new Set(habitsOut.flatMap((habit) => habit.entries.map((entry) => entry.hash)));
  const unanchoredDrafts = [...verifiedEntries.values()].filter((entry) => !entry.anchored);

  for (const entry of verifiedEntries.values()) {
    if (!claimed.has(entry.hash) && entry.entry.type !== "start") {
      args.warnings.push(`Entry ${entry.hash} is not linked to a start chain.`);
    }
  }

  const ok = args.errors.length === 0 && looseEnds.length === 0;

  return {
    ok,
    protocol: "SV1",
    network: habits.network,
    address: habits.btc,
    sourceUrl: args.sourceUrl,
    init: args.init,
    profile: habits.profile,
    habits: habitsOut,
    looseEnds,
    unanchoredDrafts,
    ignoredPayloads: args.ignoredPayloads,
    warnings: args.warnings,
    errors: args.errors,
    checkedAt: args.checkedAt,
    transactionCount: args.transactions.length,
  };
}

function buildHabits(
  indexed: IndexedEntry[],
  verifiedEntries: Map<string, VerifiedEntry>,
  now: Date,
  warnings: string[],
): VerifiedHabit[] {
  const children = new Map<string, IndexedEntry[]>();
  for (const item of indexed) {
    if (item.entry.type === "start") continue;
    const list = children.get(item.entry.prev) ?? [];
    list.push(item);
    children.set(item.entry.prev, list);
  }

  const habits: VerifiedHabit[] = [];
  for (const start of indexed.filter((item) => item.entry.type === "start")) {
    const chain: VerifiedEntry[] = [];
    const seen = new Set<string>();
    let cursor: IndexedEntry | undefined = start;
    while (cursor && !seen.has(cursor.hash)) {
      seen.add(cursor.hash);
      const verified = verifiedEntries.get(cursor.hash);
      if (verified) chain.push(verified);
      const next: IndexedEntry[] = children.get(cursor.hash) ?? [];
      if (next.length > 1) {
        warnings.push(`Entry ${cursor.hash} has more than one continuation; using the first in file order.`);
      }
      cursor = next[0];
      if (cursor?.entry.type === "end" || cursor?.entry.type === "complete") {
        const closedVerified = verifiedEntries.get(cursor.hash);
        if (closedVerified) chain.push(closedVerified);
        break;
      }
    }

    const startEntry = start.entry as StartEntry;
    let title = startEntry.title ?? null;
    let rule = startEntry.rule;
    let currentChangePayees = changePayees(startEntry);
    let currentEndPayees = endPayees(startEntry);
    let changeSats = startEntry.change_sats;
    let endSats = startEntry.end_sats;
    let until = startEntry.until ?? null;
    let reason: string | null = null;
    let proofUrl: string | null = null;
    let completeNote: string | null = null;
    let tipAnchoredStartOrChange = false;
    let ended = false;
    let completed = false;
    let sawAnchored = false;

    for (const item of chain) {
      if (!item.anchored) continue;
      if (item.entry.type === "change") {
        if (item.payment && !item.payment.ok) continue;
        if (item.entry.title !== undefined) title = item.entry.title;
        rule = item.entry.rule;
        currentChangePayees = changePayees(item.entry);
        currentEndPayees = endPayees(item.entry);
        changeSats = item.entry.change_sats;
        endSats = item.entry.end_sats;
        until = item.entry.until ?? null;
        tipAnchoredStartOrChange = true;
        sawAnchored = true;
      } else if (item.entry.type === "end") {
        if (item.payment && !item.payment.ok) continue;
        reason = item.entry.reason;
        ended = true;
        sawAnchored = true;
      } else if (item.entry.type === "complete") {
        completeNote = item.entry.note ?? null;
        proofUrl = item.entry.proof_url ?? null;
        completed = true;
        sawAnchored = true;
      } else if (item.entry.type === "start") {
        tipAnchoredStartOrChange = true;
        sawAnchored = true;
      }
    }

    let status: HabitStatus;
    if (!sawAnchored) status = "Unanchored draft";
    else if (ended) status = until ? "Failed" : "Ended";
    else if (completed) status = "Completed";
    else if (tipAnchoredStartOrChange && until && isUntilPast(until, now)) status = "Completed";
    else status = "Active";

    habits.push({
      id: start.hash,
      status,
      title,
      rule,
      changePayees: currentChangePayees,
      endPayees: currentEndPayees,
      changeSats,
      endSats,
      until,
      daysRemaining: status === "Active" && until ? daysUntil(until, now) : null,
      reason,
      proofUrl,
      completeNote,
      entries: chain,
    });
  }

  return habits;
}

function collectActions(
  transactions: ChainTransaction[],
  address: string,
  ignored: VerificationResult["ignoredPayloads"],
): SeenAction[] {
  const actions: SeenAction[] = [];
  for (const tx of transactions) {
    const payloads = extractOpReturnPayloads(tx);
    if (payloads.length === 0) continue;
    const spends = transactionSpendsAddress(tx, address);
    for (const payload of payloads) {
      const parsed = parseSv1Payload(payload);
      if (!parsed) {
        if (payload.startsWith("SV1:")) {
          ignored.push({ txid: tx.txid, reason: "SV1 payload is malformed or exceeds 80 bytes", payload });
        }
        continue;
      }
      if (!spends) {
        ignored.push({
          txid: tx.txid,
          reason: "Sender check failed: btc is not an input of this transaction",
          payload,
        });
        continue;
      }
      if (parsed.type === "INIT") continue;
      actions.push({
        kind: parsed.type,
        hash: parsed.hash,
        txid: tx.txid,
        confirmed: Boolean(tx.status?.confirmed),
        blockHeight: tx.status?.block_height ?? null,
        blockTime: tx.status?.block_time ?? null,
        payload,
        tx,
      });
    }
  }
  return actions;
}

function findLatestInit(
  transactions: ChainTransaction[],
  address: string,
  ignored: VerificationResult["ignoredPayloads"],
): InitRecord | null {
  const ordered = [...transactions].sort(compareTransactions);
  let latest: InitRecord | null = null;
  for (const tx of ordered) {
    const payloads = extractOpReturnPayloads(tx);
    for (const payload of payloads) {
      const parsed = parseSv1Payload(payload);
      if (!parsed || parsed.type !== "INIT") continue;
      if (!transactionSpendsAddress(tx, address)) {
        ignored.push({
          txid: tx.txid,
          reason: "Sender check failed: btc is not an input of this transaction",
          payload,
        });
        continue;
      }
      latest = {
        url: parsed.url,
        txid: tx.txid,
        confirmed: Boolean(tx.status?.confirmed),
        blockHeight: tx.status?.block_height ?? null,
      };
    }
  }
  return latest;
}

function paymentForAction(
  action: SeenAction,
  fileEntry: IndexedEntry,
  byHash: Map<string, IndexedEntry>,
): PaymentCheck {
  if (fileEntry.entry.type !== "change" && fileEntry.entry.type !== "end") {
    return paymentAgainst(action, null);
  }
  const previous = byHash.get(fileEntry.entry.prev) ?? null;
  return paymentAgainst(action, previous);
}

function paymentAgainst(action: SeenAction, previous: IndexedEntry | null): PaymentCheck {
  if (!previous || (previous.entry.type !== "start" && previous.entry.type !== "change")) {
    return {
      required: true,
      ok: false,
      requiredSats: null,
      paidSats: null,
      payee: null,
      payees: null,
      previousHash: previous?.hash ?? null,
    };
  }

  const terms = previous.entry as StartEntry | ChangeEntry;
  const requiredSats = action.kind === "E" ? terms.end_sats : terms.change_sats;
  const payees = action.kind === "E" ? endPayees(terms) : changePayees(terms);
  const best = bestPayeePayment(action.tx, payees);
  return {
    required: true,
    ok: best.paidSats >= requiredSats,
    requiredSats,
    paidSats: best.paidSats,
    payee: best.address,
    payees,
    previousHash: previous.hash,
  };
}

function bestPayeePayment(
  tx: SeenAction["tx"],
  payees: Record<string, string>,
): { address: string | null; paidSats: number } {
  let address: string | null = null;
  let paidSats = 0;
  for (const candidate of payeeAddresses(payees)) {
    const paid = paidToAddress(tx, candidate);
    if (address === null || paid > paidSats) {
      address = candidate;
      paidSats = paid;
    }
  }
  return { address, paidSats };
}

function paymentDetail(kind: "C" | "E", payment: PaymentCheck): string {
  if (payment.requiredSats === null || !payment.payees) {
    return `On-chain ${kind} payment could not be matched to a previous payee.`;
  }
  const paidTo = payment.payee ? ` to ${payment.payee}` : "";
  return `On-chain ${kind} paid ${payment.paidSats ?? 0} sats${paidTo}; ${payment.requiredSats} sats were required to one of: ${formatPayees(payment.payees)}.`;
}

function actionMatchesEntry(kind: "S" | "C" | "E" | "D", entry: HabitEntry): boolean {
  if (kind === "S") return entry.type === "start";
  if (kind === "C") return entry.type === "change";
  if (kind === "D") return entry.type === "complete";
  return entry.type === "end";
}

function entryKind(entry: HabitEntry): "S" | "C" | "E" | "D" {
  if (entry.type === "start") return "S";
  if (entry.type === "change") return "C";
  if (entry.type === "complete") return "D";
  return "E";
}

function stripTx(action: SeenAction): AnchoredAction {
  return {
    kind: action.kind,
    hash: action.hash,
    txid: action.txid,
    confirmed: action.confirmed,
    blockHeight: action.blockHeight,
    blockTime: action.blockTime,
    payload: action.payload,
  };
}

function emptyResult(args: {
  network: Network;
  address: string;
  sourceUrl: string | null;
  init: InitRecord | null;
  warnings: string[];
  errors: string[];
  ignoredPayloads: VerificationResult["ignoredPayloads"];
  checkedAt: string;
  transactionCount: number;
}): VerificationResult {
  return {
    ok: false,
    protocol: "SV1",
    network: args.network,
    address: args.address,
    sourceUrl: args.sourceUrl,
    init: args.init,
    profile: null,
    habits: [],
    looseEnds: [],
    unanchoredDrafts: [],
    ignoredPayloads: args.ignoredPayloads,
    warnings: args.warnings,
    errors: args.errors,
    checkedAt: args.checkedAt,
    transactionCount: args.transactionCount,
  };
}

export function explorerTxUrl(network: Network, txid: string): string {
  if (network === "testnet4") return `https://mempool.space/testnet4/tx/${txid}`;
  return `https://mempool.space/tx/${txid}`;
}

export function todayUtc(now = new Date()): string {
  return utcDateString(now);
}
