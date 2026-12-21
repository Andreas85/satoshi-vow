import { opReturnScriptHex } from "../src/opreturn";
import type { ChainTransaction } from "../src/types";

export const ADDRESS = "tb1qsatoshivowsender000000000000000000000";
export const CHARITY = "tb1qsatoshivowcharity00000000000000000000";
export const ANTI_CHARITY = "tb1qsatoshivowantichar0000000000000000000";
export const OTHER = "tb1qsomeothersender0000000000000000000000";

export function tx(options: {
  txid: string;
  sender?: string;
  payload?: string;
  payments?: Array<{ address: string; value: number }>;
  height?: number;
  confirmed?: boolean;
}): ChainTransaction {
  const confirmed = options.confirmed ?? true;
  const vout = [
    ...(options.payload
      ? [
          {
            scriptpubkey: opReturnScriptHex(options.payload),
            scriptpubkey_type: "op_return",
            value: 0,
          },
        ]
      : []),
    ...(options.payments ?? []).map((payment) => ({
      scriptpubkey_address: payment.address,
      scriptpubkey_type: "v0_p2wpkh",
      value: payment.value,
    })),
  ];

  return {
    txid: options.txid,
    vin: [
      {
        prevout: {
          scriptpubkey_address: options.sender ?? ADDRESS,
          value: 1_000_000,
        },
      },
    ],
    vout,
    status: {
      confirmed,
      block_height: confirmed ? (options.height ?? 100) : null,
      block_time: confirmed ? 1_700_000_000 + (options.height ?? 100) : null,
    },
  };
}
