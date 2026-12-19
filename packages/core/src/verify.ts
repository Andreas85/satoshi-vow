import {
  compareTransactions,
  EsploraChainProvider,
  paidToAddress,
  transactionSpendsAddress,
} from "./chain";
import { fetchHabitsJson } from "./fetch-habits";
import { hashEntry } from "./hash";
import { extractOpReturnPayloads } from "./opreturn";
import { parseHp1Payload } from "./payload";
import { isUntilPast, parseHabitsFile, utcDateString } from "./schema";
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
  VerifiedUpdate,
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
        errors.push("No valid HP1:INIT URL was found for this address.");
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
        errors.push("Provide a habits.json URL, a Bitcoin address, or a habits.json document.");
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
      });
    }

    const habits = parseHabitsFile(habitsJson);
    if (options.network && options.network !== habits.network) {
      warnings.push(
        `Requested network ${options.network} differs from habits.json network ${habits.network}. Using ${habits.network}.`,
      );
    }
    if (address && address !== habits.btc) {
      errors.push("The lookup address does not match habits.json btc.");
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
        warnings.push(`Latest HP1:INIT URL is ${init.url}, which differs from the verified URL.`);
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
      args.warnings.push(`Duplicate entry hash ${item.hash} in habits.json.`);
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
  const flaggedPayment = new Set<string>();

  for (const action of firstAnchor.values()) {
    const fileEntry = byHash.get(action.hash);
    if (!fileEntry) {
      looseEnds.push({
        kind: "Loose end (missing from file)",
        hash: action.hash,
        action: action.kind,
        txid: action.txid,
        detail: `On-chain ${action.kind} hash is missing from habits.json.`,
        requiredSats: null,
        paidSats: null,
        charity: null,
      });
    } else if (!actionMatchesEntry(action.kind, fileEntry.entry)) {
      args.warnings.push(
        `On-chain ${action.kind} hash ${action.hash} does not match the ${fileEntry.entry.type} entry in habits.json.`,
      );
    }

    if (action.kind === "C" || action.kind === "E") {
      const payment = paymentForAction(action, fileEntry, byHash, firstAnchor, indexed, ordered, habits.btc);
      if (!payment.ok) {
        flaggedPayment.add(action.txid + action.hash);
        looseEnds.push({
          kind: "Loose end (unpaid or underpaid penalty)",
          hash: action.hash,
          action: action.kind,
          txid: action.txid,
          detail: paymentDetail(action.kind, payment),
          requiredSats: payment.requiredSats,
          paidSats: payment.paidSats,
          charity: payment.charity,
        });
      }
    }
  }

  const updatesByHash = new Map<string, VerifiedUpdate[]>();
  const orphanUpdates: VerifiedUpdate[] = [];
  for (const update of habits.updates) {
    const verified: VerifiedUpdate = { ...update };
    if (!byHash.has(update.entry_hash)) {
      orphanUpdates.push(verified);
      continue;
    }
    const list = updatesByHash.get(update.entry_hash) ?? [];
    list.push(verified);
    updatesByHash.set(update.entry_hash, list);
  }

  const verifiedEntries = new Map<string, VerifiedEntry>();
  for (const item of indexed) {
    const kind = entryKind(item.entry);
    const anchor = firstAnchor.get(`${kind}:${item.hash}`) ?? null;
    const anchored = Boolean(anchor && actionMatchesEntry(kind, item.entry));
    let payment: PaymentCheck | null = null;
    if (anchored && anchor && (item.entry.type === "change" || item.entry.type === "end")) {
      payment = paymentForAction(anchor, item, byHash, firstAnchor, indexed, ordered, habits.btc);
    }
    verifiedEntries.set(item.hash, {
      index: item.index,
      hash: item.hash,
      entry: item.entry,
      anchored,
      anchor: anchored && anchor ? stripTx(anchor) : null,
      payment,
      status: anchored ? "Recorded" : "Unanchored draft",
      updates: updatesByHash.get(item.hash) ?? [],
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
    protocol: "HP1",
    network: habits.network,
    address: habits.btc,
    sourceUrl: args.sourceUrl,
    init: args.init,
    profile: habits.profile,
    habits: habitsOut,
    looseEnds,
    unanchoredDrafts,
    orphanUpdates,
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
      if (cursor?.entry.type === "end") {
        const endVerified = verifiedEntries.get(cursor.hash);
        if (endVerified) chain.push(endVerified);
        break;
      }
    }

    const startEntry = start.entry as StartEntry;
    let rule = startEntry.rule;
    let charity = startEntry.charity;
    let changeSats = startEntry.change_sats;
    let endSats = startEntry.end_sats;
    let until = startEntry.until;
    let reason: string | null = null;
    let tipAnchoredStartOrChange = false;
    let ended = false;
    let changed = false;
    let sawAnchored = false;

    for (const item of chain) {
      if (!item.anchored) continue;
      if (item.entry.type === "change") {
        if (item.payment && !item.payment.ok) continue;
        rule = item.entry.rule;
        charity = item.entry.charity;
        changeSats = item.entry.change_sats;
        endSats = item.entry.end_sats;
        until = item.entry.until;
        changed = true;
        tipAnchoredStartOrChange = true;
        sawAnchored = true;
      } else if (item.entry.type === "end") {
        if (item.payment && !item.payment.ok) continue;
        reason = item.entry.reason;
        ended = true;
        sawAnchored = true;
      } else if (item.entry.type === "start") {
        tipAnchoredStartOrChange = true;
        sawAnchored = true;
      }
    }

    let status: HabitStatus;
    if (!sawAnchored) status = "Unanchored draft";
    else if (ended) status = "Ended";
    else if (tipAnchoredStartOrChange && isUntilPast(until, now)) status = "Completed";
    else if (changed) status = "Changed";
    else status = "Active";

    const updates = chain.flatMap((item) => item.updates);
    habits.push({
      id: start.hash,
      status,
      rule,
      charity,
      changeSats,
      endSats,
      until,
      reason,
      entries: chain,
      updates,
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
      const parsed = parseHp1Payload(payload);
      if (!parsed) {
        if (payload.startsWith("HP1:")) {
          ignored.push({ txid: tx.txid, reason: "HP1 payload is malformed or exceeds 80 bytes", payload });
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
      const parsed = parseHp1Payload(payload);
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
  fileEntry: IndexedEntry | undefined,
  byHash: Map<string, IndexedEntry>,
  firstAnchor: Map<string, SeenAction>,
  indexed: IndexedEntry[],
  ordered: ChainTransaction[],
  address: string,
): PaymentCheck {
  if (fileEntry && (fileEntry.entry.type === "change" || fileEntry.entry.type === "end")) {
    const previous = byHash.get(fileEntry.entry.prev) ?? null;
    return paymentAgainst(action, previous);
  }

  const open = openHabitsBefore(action.tx, firstAnchor, byHash, indexed, ordered, address);
  if (open.length === 1) return paymentAgainst(action, open[0]);
  if (open.length === 0) return paymentAgainst(action, null);

  const checks = open.map((previous) => paymentAgainst(action, previous));
  if (checks.every((check) => !check.ok)) {
    const paidChecks = checks.filter((check) => (check.paidSats ?? 0) > 0);
    const focus = paidChecks.length === 1 ? paidChecks[0] : checks[0];
    const required = paidChecks.length === 1
      ? focus.requiredSats
      : Math.min(...checks.map((check) => check.requiredSats ?? Number.POSITIVE_INFINITY));
    return {
      required: true,
      ok: false,
      requiredSats: required !== null && Number.isFinite(required) ? required : null,
      paidSats: paidChecks.length === 1 ? focus.paidSats : Math.max(...checks.map((check) => check.paidSats ?? 0)),
      charity: focus.charity,
      previousHash: null,
    };
  }

  return {
    required: true,
    ok: true,
    requiredSats: null,
    paidSats: null,
    charity: null,
    previousHash: null,
  };
}

function paymentAgainst(action: SeenAction, previous: IndexedEntry | null): PaymentCheck {
  if (!previous || (previous.entry.type !== "start" && previous.entry.type !== "change")) {
    return {
      required: true,
      ok: false,
      requiredSats: null,
      paidSats: null,
      charity: null,
      previousHash: previous?.hash ?? null,
    };
  }

  const terms = previous.entry as StartEntry | ChangeEntry;
  const requiredSats = action.kind === "E" ? terms.end_sats : terms.change_sats;
  const paidSats = paidToAddress(action.tx, terms.charity);
  return {
    required: true,
    ok: paidSats >= requiredSats,
    requiredSats,
    paidSats,
    charity: terms.charity,
    previousHash: previous.hash,
  };
}

function openHabitsBefore(
  tx: ChainTransaction,
  firstAnchor: Map<string, SeenAction>,
  byHash: Map<string, IndexedEntry>,
  indexed: IndexedEntry[],
  ordered: ChainTransaction[],
  address: string,
): IndexedEntry[] {
  const txIndex = ordered.findIndex((item) => item.txid === tx.txid);
  const priorActions = [...firstAnchor.values()].filter((action) => {
    const index = ordered.findIndex((item) => item.txid === action.txid);
    return index >= 0 && index < txIndex;
  });

  const anchored = new Map<string, SeenAction>();
  for (const action of priorActions) {
    anchored.set(`${action.kind}:${action.hash}`, action);
  }

  const tips: IndexedEntry[] = [];
  for (const start of indexed.filter((item) => item.entry.type === "start")) {
    const startAnchor = anchored.get(`S:${start.hash}`);
    if (!startAnchor) continue;
    let tip = start;
    let closed = false;
    let guard = 0;
    while (guard++ < indexed.length + 1) {
      const continuation = indexed.find(
        (item) =>
          (item.entry.type === "change" || item.entry.type === "end") &&
          item.entry.prev === tip.hash &&
          anchored.has(`${entryKind(item.entry)}:${item.hash}`),
      );
      if (!continuation) break;
      if (continuation.entry.type === "end") {
        const endAction = anchored.get(`E:${continuation.hash}`);
        if (endAction) {
          const payment = paymentForKnownPrevious(endAction, tip);
          if (payment) closed = true;
        }
        break;
      }
      const changeAction = anchored.get(`C:${continuation.hash}`);
      if (!changeAction) break;
      const payment = paymentForKnownPrevious(changeAction, tip);
      if (!payment) break;
      tip = continuation;
    }
    if (!closed) tips.push(tip);
  }

  void byHash;
  void address;
  return tips;
}

function paymentForKnownPrevious(action: SeenAction, previous: IndexedEntry): boolean {
  if (previous.entry.type !== "start" && previous.entry.type !== "change") return false;
  const required = action.kind === "E" ? previous.entry.end_sats : previous.entry.change_sats;
  return paidToAddress(action.tx, previous.entry.charity) >= required;
}

function paymentDetail(kind: "C" | "E", payment: PaymentCheck): string {
  if (payment.requiredSats === null || payment.charity === null) {
    return `On-chain ${kind} payment could not be matched to a previous charity commitment.`;
  }
  return `On-chain ${kind} paid ${payment.paidSats ?? 0} sats to ${payment.charity}; ${payment.requiredSats} sats were required.`;
}

function actionMatchesEntry(kind: "S" | "C" | "E", entry: HabitEntry): boolean {
  if (kind === "S") return entry.type === "start";
  if (kind === "C") return entry.type === "change";
  return entry.type === "end";
}

function entryKind(entry: HabitEntry): "S" | "C" | "E" {
  if (entry.type === "start") return "S";
  if (entry.type === "change") return "C";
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
    protocol: "HP1",
    network: args.network,
    address: args.address,
    sourceUrl: args.sourceUrl,
    init: args.init,
    profile: null,
    habits: [],
    looseEnds: [],
    unanchoredDrafts: [],
    orphanUpdates: [],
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
