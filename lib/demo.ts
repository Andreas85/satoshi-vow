import { hashEntry, opReturnScriptHex } from "@habitproof/core";
import type { ChainTransaction, ChangeEntry, HabitsFile, StartEntry } from "@habitproof/core";

export const DEMO_ADDRESS = "tb1q9habitproofdemo7sender0address0xx4w3k2";
export const DEMO_CHARITY = "tb1q8openbooks4charity0address0demo9k2m1";
export const DEMO_READ_CHARITY = "tb1q7pagefund6charity0address0demo4n8p2";
export const DEMO_URL = "https://example.com/habitproof/lina/habits.json";

const startWalk: StartEntry = {
  type: "start",
  rule: "Walk outside for 30 minutes before noon.",
  change_sats: 200000,
  end_sats: 300000,
  charity: DEMO_CHARITY,
  until: "2027-12-19",
};

const startVideo: StartEntry = {
  type: "start",
  rule: "No short-form video.",
  change_sats: 200000,
  end_sats: 300000,
  charity: DEMO_CHARITY,
  until: "2027-12-19",
};

const startWrite: StartEntry = {
  type: "start",
  rule: "Write 500 words before dinner.",
  change_sats: 150000,
  end_sats: 250000,
  charity: DEMO_CHARITY,
  until: "2026-06-01",
};

const startRead: StartEntry = {
  type: "start",
  rule: "Read 20 pages before bed.",
  change_sats: 200000,
  end_sats: 300000,
  charity: DEMO_READ_CHARITY,
  until: "2027-12-19",
};

const draftJapanese: StartEntry = {
  type: "start",
  rule: "Learn 10 Japanese words each morning.",
  change_sats: 100000,
  end_sats: 150000,
  charity: DEMO_CHARITY,
  until: "2027-12-19",
};

export const DEMO_HASHES = {
  walk: hashEntry(startWalk),
  video: hashEntry(startVideo),
  write: hashEntry(startWrite),
  read: hashEntry(startRead),
  draft: hashEntry(draftJapanese),
};

const changeVideo: ChangeEntry = {
  type: "change",
  prev: DEMO_HASHES.video,
  rule: "No short-form video on weekdays.",
  change_sats: 150000,
  end_sats: 250000,
  charity: DEMO_CHARITY,
  until: "2027-12-19",
};

const deletedReadChange: ChangeEntry = {
  type: "change",
  prev: DEMO_HASHES.read,
  rule: "Read 5 pages before bed.",
  change_sats: 200000,
  end_sats: 300000,
  charity: DEMO_CHARITY,
  until: "2027-12-19",
};

export const DEMO_HASHES_EXTRA = {
  videoChange: hashEntry(changeVideo),
  deletedReadChange: hashEntry(deletedReadChange),
};

export const demoHabits: HabitsFile = {
  version: "HP1",
  network: "testnet4",
  btc: DEMO_ADDRESS,
  profile: {
    name: "Lina Okonkwo",
    website: "https://example.com/lina",
  },
  entries: [startWalk, startVideo, changeVideo, startWrite, startRead, draftJapanese],
  updates: [
    {
      entry_hash: DEMO_HASHES.walk,
      date: "2026-12-16",
      note: "Walked the canal path before the rain.",
      proof_url: "https://example.com/lina/proofs/walk-2026-12-16",
    },
    {
      entry_hash: DEMO_HASHES.walk,
      date: "2026-12-17",
      note: "Thirty-four minutes, same route.",
      proof_url: "https://example.com/lina/proofs/walk-2026-12-17",
    },
    {
      entry_hash: DEMO_HASHES.walk,
      date: "2026-12-18",
      note: "Finished before 11:40.",
      proof_url: "https://example.com/lina/proofs/walk-2026-12-18",
    },
    {
      entry_hash: DEMO_HASHES_EXTRA.videoChange,
      date: "2026-12-18",
      note: "Weekday evening, no feeds opened.",
      proof_url: "https://example.com/lina/proofs/video-2026-12-18",
    },
  ],
};

function demoTx(options: {
  txid: string;
  payload: string;
  payments?: Array<{ address: string; value: number }>;
  height: number;
}): ChainTransaction {
  return {
    txid: options.txid,
    vin: [
      {
        prevout: {
          scriptpubkey_address: DEMO_ADDRESS,
          value: 2_500_000,
        },
      },
    ],
    vout: [
      {
        scriptpubkey: opReturnScriptHex(options.payload),
        scriptpubkey_type: "op_return",
        value: 0,
      },
      ...(options.payments ?? []).map((payment) => ({
        scriptpubkey_address: payment.address,
        scriptpubkey_type: "v0_p2wpkh",
        value: payment.value,
      })),
    ],
    status: {
      confirmed: true,
      block_height: options.height,
      block_time: 1_735_000_000 + options.height,
    },
  };
}

export const demoTransactions: ChainTransaction[] = [
  demoTx({
    txid: "a1".repeat(32),
    payload: `HP1:INIT:${DEMO_URL}`,
    height: 120100,
  }),
  demoTx({
    txid: "b2".repeat(32),
    payload: `HP1:S:${DEMO_HASHES.walk}`,
    height: 120110,
  }),
  demoTx({
    txid: "c3".repeat(32),
    payload: `HP1:S:${DEMO_HASHES.video}`,
    height: 120120,
  }),
  demoTx({
    txid: "d4".repeat(32),
    payload: `HP1:C:${DEMO_HASHES_EXTRA.videoChange}`,
    payments: [{ address: DEMO_CHARITY, value: 200000 }],
    height: 120140,
  }),
  demoTx({
    txid: "e5".repeat(32),
    payload: `HP1:S:${DEMO_HASHES.write}`,
    height: 120150,
  }),
  demoTx({
    txid: "f6".repeat(32),
    payload: `HP1:S:${DEMO_HASHES.read}`,
    height: 120160,
  }),
  demoTx({
    txid: "17".repeat(32),
    payload: `HP1:C:${DEMO_HASHES_EXTRA.deletedReadChange}`,
    payments: [{ address: DEMO_READ_CHARITY, value: 25000 }],
    height: 120180,
  }),
];