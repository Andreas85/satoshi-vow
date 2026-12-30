export type Network = "mainnet" | "testnet4";

export type HabitStatus =
  | "Active"
  | "Ended"
  | "Failed"
  | "Completed"
  | "Unanchored draft";

export type LooseEndKind =
  | "Loose end (missing from file)"
  | "Loose end (unpaid or underpaid penalty)";

export interface Profile {
  name: string;
  website: string;
}

export type Payees = Record<string, string>;

export interface StartEntry {
  type: "start";
  title?: string;
  rule: string;
  change_sats: number;
  end_sats: number;
  change_payees: Payees;
  end_payees: Payees;
  until?: string;
}

export interface ChangeEntry {
  type: "change";
  prev: string;
  title?: string;
  rule: string;
  change_sats: number;
  end_sats: number;
  change_payees: Payees;
  end_payees: Payees;
  until?: string;
}

export interface EndEntry {
  type: "end";
  prev: string;
  reason: string;
}

export interface CompleteEntry {
  type: "complete";
  prev: string;
  note?: string;
  proof_url?: string;
}

export type HabitEntry = StartEntry | ChangeEntry | EndEntry | CompleteEntry;

export interface HabitsFile {
  version: "SV1";
  network: Network;
  btc: string;
  profile: Profile;
  entries: HabitEntry[];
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
  payee: string | null;
  payees: Payees | null;
  previousHash: string | null;
}

export interface AnchoredAction {
  kind: "S" | "C" | "E" | "D";
  hash: string;
  txid: string;
  confirmed: boolean;
  blockHeight: number | null;
  blockTime: number | null;
  payload: string;
}

export interface VerifiedEntry {
  index: number;
  hash: string;
  entry: HabitEntry;
  anchored: boolean;
  anchor: AnchoredAction | null;
  payment: PaymentCheck | null;
  status: HabitStatus | "Recorded";
}

export interface VerifiedHabit {
  id: string;
  status: HabitStatus;
  title: string | null;
  rule: string;
  changePayees: Payees;
  endPayees: Payees;
  changeSats: number;
  endSats: number;
  until: string | null;
  daysRemaining: number | null;
  reason: string | null;
  proofUrl: string | null;
  completeNote: string | null;
  entries: VerifiedEntry[];
}

export interface LooseEnd {
  kind: LooseEndKind;
  hash: string;
  action: "S" | "C" | "E" | "D";
  txid: string;
  detail: string;
  requiredSats: number | null;
  paidSats: number | null;
  payee: string | null;
}

export interface InitRecord {
  url: string;
  txid: string;
  confirmed: boolean;
  blockHeight: number | null;
}

export interface VerificationResult {
  ok: boolean;
  protocol: "SV1";
  network: Network;
  address: string;
  sourceUrl: string | null;
  init: InitRecord | null;
  profile: Profile | null;
  habits: VerifiedHabit[];
  looseEnds: LooseEnd[];
  unanchoredDrafts: VerifiedEntry[];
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
  allowLocalhost?: boolean;
  now?: Date;
}
