import type { ChainProvider, ChainTransaction, Network } from "./types";

export const DEFAULT_ESPLORA: Record<Network, { primary: string; fallback?: string }> = {
  mainnet: {
    primary: "https://mempool.space/api",
    fallback: "https://blockstream.info/api",
  },
  testnet4: {
    primary: "https://mempool.space/testnet4/api",
  },
};

const MAX_CHAIN_PAGES = 200;
const REQUEST_TIMEOUT_MS = 20_000;

export interface EsploraChainProviderOptions {
  network?: Network;
  baseUrl?: string;
  fallbackUrl?: string;
  fetchImpl?: typeof fetch;
}

export class EsploraChainProvider implements ChainProvider {
  readonly network: Network;
  readonly baseUrl: string;
  readonly fallbackUrl: string | null;
  private readonly fetchImpl: typeof fetch;

  constructor(options: EsploraChainProviderOptions = {}) {
    this.network = options.network ?? "mainnet";
    const defaults = DEFAULT_ESPLORA[this.network];
    this.baseUrl = trimSlash(options.baseUrl ?? defaults.primary);
    this.fallbackUrl = options.baseUrl
      ? null
      : options.fallbackUrl
        ? trimSlash(options.fallbackUrl)
        : defaults.fallback
          ? trimSlash(defaults.fallback)
          : null;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async getAddressTransactions(address: string): Promise<ChainTransaction[]> {
    try {
      return await this.fetchAll(this.baseUrl, address);
    } catch (primaryError) {
      if (!this.fallbackUrl) throw primaryError;
      try {
        return await this.fetchAll(this.fallbackUrl, address);
      } catch (fallbackError) {
        const primaryMessage = primaryError instanceof Error ? primaryError.message : String(primaryError);
        const fallbackMessage = fallbackError instanceof Error ? fallbackError.message : String(fallbackError);
        throw new Error(
          `Esplora lookup failed at ${this.baseUrl} (${primaryMessage}) and ${this.fallbackUrl} (${fallbackMessage})`,
        );
      }
    }
  }

  private async fetchAll(baseUrl: string, address: string): Promise<ChainTransaction[]> {
    const encoded = encodeURIComponent(address);
    const first = await this.getJson<ChainTransaction[]>(`${baseUrl}/address/${encoded}/txs`);
    const seen = new Set<string>();
    const transactions: ChainTransaction[] = [];

    const pushAll = (batch: ChainTransaction[]) => {
      for (const tx of batch) {
        if (!tx?.txid || seen.has(tx.txid)) continue;
        seen.add(tx.txid);
        transactions.push(normalizeTransaction(tx));
      }
    };

    pushAll(first);

    let confirmed = first.filter((tx) => tx.status?.confirmed);
    let pages = 0;
    while (confirmed.length >= 25 && pages < MAX_CHAIN_PAGES) {
      const last = confirmed[confirmed.length - 1];
      const page = await this.getJson<ChainTransaction[]>(
        `${baseUrl}/address/${encoded}/txs/chain/${encodeURIComponent(last.txid)}`,
      );
      if (page.length === 0) break;
      pushAll(page);
      confirmed = page.filter((tx) => tx.status?.confirmed);
      pages++;
      if (page.length < 25) break;
    }

    return transactions;
  }

  private async getJson<T>(url: string): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await this.fetchImpl(url, {
        method: "GET",
        headers: { accept: "application/json" },
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} from ${url}`);
      }
      return (await response.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }
}

export function compareTransactions(a: ChainTransaction, b: ChainTransaction): number {
  const aConfirmed = a.status?.confirmed ? 1 : 0;
  const bConfirmed = b.status?.confirmed ? 1 : 0;
  if (aConfirmed !== bConfirmed) return aConfirmed - bConfirmed;
  if (aConfirmed && bConfirmed) {
    const heightDiff = (a.status?.block_height ?? 0) - (b.status?.block_height ?? 0);
    if (heightDiff !== 0) return heightDiff;
  }
  return a.txid.localeCompare(b.txid);
}

export function transactionSpendsAddress(tx: ChainTransaction, address: string): boolean {
  return (tx.vin ?? []).some((input) => input.prevout?.scriptpubkey_address === address);
}

export function paidToAddress(tx: ChainTransaction, address: string): number {
  return (tx.vout ?? []).reduce((sum, output) => {
    if (output.scriptpubkey_address === address) return sum + (output.value ?? 0);
    return sum;
  }, 0);
}

function normalizeTransaction(tx: ChainTransaction): ChainTransaction {
  return {
    txid: tx.txid,
    vin: Array.isArray(tx.vin) ? tx.vin : [],
    vout: Array.isArray(tx.vout) ? tx.vout : [],
    status: tx.status,
  };
}

function trimSlash(url: string): string {
  return url.replace(/\/+$/, "");
}
