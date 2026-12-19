export type Network = "mainnet" | "testnet4";

export type HabitStatus =
  | "Active"
  | "Changed"
  | "Ended"
  | "Completed"
  | "Unanchored draft";

export type LooseEndKind =
  | "Loose end (missing from file)"
  | "Loose end (unpaid or underpaid penalty)";

export interface Profile {
  name: string;
  website: string;
}

export interface StartEntry {
  type: "start";
  rule: string;
  change_sats: number;
  end_sats: number;
  charity: string;
  until: string;
}

export interface ChangeEntry {
  type: "change";
  prev: string;
  rule: string;
  change_sats: number;
  end_sats: number;
  charity: string;
  until: string;
}

export interface EndEntry {
  type: "end";
  prev: string;
  reason: string;
}

export type HabitEntry = StartEntry | ChangeEntry | EndEntry;

export interface HabitUpdate {
  entry_hash: string;
  date: string;
  note: string;
  proof_url: string;
}

export interface HabitsFile {
  version: "HP1";
  network: Network;
  btc: string;
  profile: Profile;
  entries: HabitEntry[];
  updates: HabitUpdate[];
}

export interface ChainPrevout {
  scriptpubkey_address?: string;
  value?: number;
  scriptpubkey?: string;
}

export interface ChainVin {
  txid?: string;
  vout?: number;
  prevout?: ChainPrevout | null;
  is_coinbase?: boolean;
}

export interface ChainVout {
  scriptpubkey?: string;
  scriptpubkey_asm?: string;
  scriptpubkey_type?: string;
  scriptpubkey_address?: string;
  value: number;
}

export interface ChainTxStatus {
  confirmed: boolean;
  block_height?: number | null;
  block_hash?: string | null;
  block_time?: number | null;
}

export interface ChainTransaction {
  txid: string;
  vin: ChainVin[];
  vout: ChainVout[];
  status?: ChainTxStatus;
}

export interface ChainProvider {
  getAddressTransactions(address: string): Promise<ChainTransaction[]>;
}

export interface PaymentCheck {
  required: boolean;
  ok: boolean;
  requiredSats: number | null;
  paidSats: number | null;
  charity: string | null;
  previousHash: string | null;
}

export interface AnchoredAction {
  kind: "S" | "C" | "E";
  hash: string;
  txid: string;
  confirmed: boolean;
  blockHeight: number | null;
  blockTime: number | null;
  payload: string;
}

export interface VerifiedUpdate {
  entry_hash: string;
  date: string;
  note: string;
  proof_url: string;
}

export interface VerifiedEntry {
  index: number;
  hash: string;
  entry: HabitEntry;
  anchored: boolean;
  anchor: AnchoredAction | null;
  payment: PaymentCheck | null;
  status: HabitStatus | "Recorded";
  updates: VerifiedUpdate[];
}

export interface VerifiedHabit {
  id: string;
  status: HabitStatus;
  rule: string;
  charity: string;
  changeSats: number;
  endSats: number;
  until: string;
  reason: string | null;
  entries: VerifiedEntry[];
  updates: VerifiedUpdate[];
}

export interface LooseEnd {
  kind: LooseEndKind;
  hash: string;
  action: "S" | "C" | "E";
  txid: string;
  detail: string;
  requiredSats: number | null;
  paidSats: number | null;
  charity: string | null;
}

export interface InitRecord {
  url: string;
  txid: string;
  confirmed: boolean;
  blockHeight: number | null;
}

export interface VerificationResult {
  ok: boolean;
  protocol: "HP1";
  network: Network;
  address: string;
  sourceUrl: string | null;
  init: InitRecord | null;
  profile: Profile | null;
  habits: VerifiedHabit[];
  looseEnds: LooseEnd[];
  unanchoredDrafts: VerifiedEntry[];
  orphanUpdates: VerifiedUpdate[];
  ignoredPayloads: Array<{ txid: string; reason: string; payload?: string }>;
  warnings: string[];
  errors: string[];
  checkedAt: string;
  transactionCount: number;
}

export interface VerifyOptions {
  url?: string;
  address?: string;
  network?: Network;
  customEsploraUrl?: string;
  habitsJson?: unknown;
  transactions?: ChainTransaction[];
  chainProvider?: ChainProvider;
  fetchImpl?: typeof fetch;
  now?: Date;
}
