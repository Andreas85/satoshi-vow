import { describe, expect, it } from "vitest";
import { hashEntry } from "../src/hash";
import { verifyHabits } from "../src/verify";
import type { HabitsFile, StartEntry, ChangeEntry, EndEntry } from "../src/types";
import { ADDRESS, ANTI_CHARITY, CHARITY, OTHER, tx } from "./helpers";

const NOW = new Date("2026-12-19T12:00:00Z");

function startEntry(rule: string, until = "2027-12-19"): StartEntry {
  return {
    type: "start",
    rule,
    change_sats: 200000,
    end_sats: 300000,
    change_payees: { charity: CHARITY },
    end_payees: { charity: CHARITY },
    until,
  };
}

function file(entries: HabitsFile["entries"]): HabitsFile {
  return {
    version: "SV1",
    network: "testnet4",
    btc: ADDRESS,
    profile: { name: "Demo", website: "https://example.com" },
    entries,
  };
}

describe("start / change / end chains", () => {
  it("verifies an anchored start as Active", async () => {
    const start = startEntry("Run 5 km before breakfast");
    const hash = hashEntry(start);
    const result = await verifyHabits({
      habitsJson: file([start]),
      transactions: [tx({ txid: "aa".repeat(32), payload: `SV1:S:${hash}`, height: 10 })],
      now: NOW,
    });

    expect(result.errors).toEqual([]);
    expect(result.habits).toHaveLength(1);
    expect(result.habits[0].status).toBe("Active");
    expect(result.habits[0].title).toBeNull();
    expect(result.looseEnds).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it("accepts a change only when the same transaction pays the previous change_sats", async () => {
    const start = startEntry("No alcohol");
    const startHash = hashEntry(start);
    const change: ChangeEntry = {
      type: "change",
      prev: startHash,
      rule: "No alcohol on weekdays",
      change_sats: 150000,
      end_sats: 250000,
      change_payees: { charity: CHARITY },
      end_payees: { charity: CHARITY },
      until: "2027-12-19",
    };
    const changeHash = hashEntry(change);

    const paid = await verifyHabits({
      habitsJson: file([start, change]),
      transactions: [
        tx({ txid: "11".repeat(32), payload: `SV1:S:${startHash}`, height: 10 }),
        tx({
          txid: "22".repeat(32),
          payload: `SV1:C:${changeHash}`,
          payments: [{ address: CHARITY, value: 200000 }],
          height: 11,
        }),
      ],
      now: NOW,
    });

    expect(paid.habits[0].status).toBe("Active");
    expect(paid.habits[0].rule).toBe("No alcohol on weekdays");
    expect(paid.looseEnds).toEqual([]);

    const underpaid = await verifyHabits({
      habitsJson: file([start, change]),
      transactions: [
        tx({ txid: "11".repeat(32), payload: `SV1:S:${startHash}`, height: 10 }),
        tx({
          txid: "22".repeat(32),
          payload: `SV1:C:${changeHash}`,
          payments: [{ address: CHARITY, value: 199999 }],
          height: 11,
        }),
      ],
      now: NOW,
    });

    expect(underpaid.habits[0].status).toBe("Active");
    expect(underpaid.habits[0].rule).toBe("No alcohol");
    expect(underpaid.looseEnds.map((item) => item.kind)).toContain(
      "Loose end (unpaid or underpaid penalty)",
    );
  });

  it("ends a habit when the end transaction pays the previous end_sats", async () => {
    const start = startEntry("Write every morning");
    const startHash = hashEntry(start);
    const end: EndEntry = { type: "end", prev: startHash, reason: "Moving the practice offline." };
    const endHash = hashEntry(end);

    const result = await verifyHabits({
      habitsJson: file([start, end]),
      transactions: [
        tx({ txid: "11".repeat(32), payload: `SV1:S:${startHash}`, height: 10 }),
        tx({
          txid: "33".repeat(32),
          payload: `SV1:E:${endHash}`,
          payments: [
            { address: CHARITY, value: 100000 },
            { address: CHARITY, value: 200000 },
          ],
          height: 12,
        }),
      ],
      now: NOW,
    });

    expect(result.habits[0].status).toBe("Failed");
    expect(result.habits[0].reason).toBe("Moving the practice offline.");
    expect(result.ok).toBe(true);
  });

  it("accepts a change paid to any listed change payee", async () => {
    const start: StartEntry = {
      ...startEntry("No alcohol"),
      change_payees: { charity: CHARITY, "anti-charity": ANTI_CHARITY },
    };
    const startHash = hashEntry(start);
    const change: ChangeEntry = {
      type: "change",
      prev: startHash,
      rule: "No alcohol on weekdays",
      change_sats: 150000,
      end_sats: 250000,
      change_payees: { charity: CHARITY },
      end_payees: { charity: CHARITY },
    };
    const changeHash = hashEntry(change);

    const paid = await verifyHabits({
      habitsJson: file([start, change]),
      transactions: [
        tx({ txid: "11".repeat(32), payload: `SV1:S:${startHash}`, height: 10 }),
        tx({
          txid: "22".repeat(32),
          payload: `SV1:C:${changeHash}`,
          payments: [{ address: ANTI_CHARITY, value: 200000 }],
          height: 11,
        }),
      ],
      now: NOW,
    });

    expect(paid.habits[0].status).toBe("Active");
    expect(paid.looseEnds).toEqual([]);
  });

  it("rejects a change whose payment is split across listed payees", async () => {
    const start: StartEntry = {
      ...startEntry("No alcohol"),
      change_payees: { charity: CHARITY, "anti-charity": ANTI_CHARITY },
    };
    const startHash = hashEntry(start);
    const change: ChangeEntry = {
      type: "change",
      prev: startHash,
      rule: "No alcohol on weekdays",
      change_sats: 150000,
      end_sats: 250000,
      change_payees: { charity: CHARITY },
      end_payees: { charity: CHARITY },
    };
    const changeHash = hashEntry(change);

    const split = await verifyHabits({
      habitsJson: file([start, change]),
      transactions: [
        tx({ txid: "11".repeat(32), payload: `SV1:S:${startHash}`, height: 10 }),
        tx({
          txid: "22".repeat(32),
          payload: `SV1:C:${changeHash}`,
          payments: [
            { address: CHARITY, value: 100000 },
            { address: ANTI_CHARITY, value: 100000 },
          ],
          height: 11,
        }),
      ],
      now: NOW,
    });

    expect(split.habits[0].status).toBe("Active");
    expect(split.looseEnds.map((item) => item.kind)).toContain(
      "Loose end (unpaid or underpaid penalty)",
    );
  });

  it("rejects a start that still uses a single charity address", async () => {
    const result = await verifyHabits({
      habitsJson: file([
        {
          type: "start",
          rule: "Old charity field",
          change_sats: 200000,
          end_sats: 300000,
          charity: CHARITY,
        } as unknown as StartEntry,
      ]),
      transactions: [],
      now: NOW,
    });

    expect(result.ok).toBe(false);
    expect(result.errors.some((error) => error.includes("charity") || error.includes("payee"))).toBe(true);
  });
});

describe("sender spoofing", () => {
  it("ignores SV1 payloads from transactions that do not spend btc", async () => {
    const start = startEntry("Meditate");
    const hash = hashEntry(start);
    const result = await verifyHabits({
      habitsJson: file([start]),
      transactions: [
        tx({
          txid: "44".repeat(32),
          sender: OTHER,
          payload: `SV1:S:${hash}`,
          height: 10,
        }),
      ],
      now: NOW,
    });

    expect(result.habits[0].status).toBe("Unanchored draft");
    expect(result.unanchoredDrafts).toHaveLength(1);
    expect(result.looseEnds).toEqual([]);
    expect(result.ignoredPayloads.some((item) => item.reason.includes("Sender check failed"))).toBe(true);
  });
});

describe("until and completion", () => {
  it("keeps a habit Active while until is still in the future", async () => {
    const start = startEntry("Daily pages", "2027-12-19");
    const hash = hashEntry(start);
    const result = await verifyHabits({
      habitsJson: file([start]),
      transactions: [tx({ txid: "55".repeat(32), payload: `SV1:S:${hash}`, height: 10 })],
      now: NOW,
    });
    expect(result.habits[0].status).toBe("Active");
    expect(result.habits[0].daysRemaining).toBe(365);
  });

  it("marks an anchored start Completed after its until date when there is no end", async () => {
    const start = startEntry("Daily pages", "2026-12-18");
    const hash = hashEntry(start);
    const result = await verifyHabits({
      habitsJson: file([start]),
      transactions: [tx({ txid: "55".repeat(32), payload: `SV1:S:${hash}`, height: 10 })],
      now: NOW,
    });
    expect(result.habits[0].status).toBe("Completed");
    expect(result.habits[0].daysRemaining).toBeNull();
  });

  it("keeps a habit Active on the until date itself", async () => {
    const start = startEntry("Daily pages", "2026-12-19");
    const hash = hashEntry(start);
    const result = await verifyHabits({
      habitsJson: file([start]),
      transactions: [tx({ txid: "55".repeat(32), payload: `SV1:S:${hash}`, height: 10 })],
      now: NOW,
    });
    expect(result.habits[0].status).toBe("Active");
    expect(result.habits[0].daysRemaining).toBe(0);
  });

  it("marks an anchored complete as Completed before the deadline and keeps the optional proof", async () => {
    const start = startEntry("Take the exam", "2027-12-19");
    const startHash = hashEntry(start);
    const complete = {
      type: "complete" as const,
      prev: startHash,
      note: "Passed the exam.",
      proof_url: "https://example.com/result",
    };
    const completeHash = hashEntry(complete);
    const result = await verifyHabits({
      habitsJson: file([start, complete]),
      transactions: [
        tx({ txid: "55".repeat(32), payload: `SV1:S:${startHash}`, height: 10 }),
        tx({ txid: "66".repeat(32), payload: `SV1:D:${completeHash}`, height: 11 }),
      ],
      now: NOW,
    });
    expect(result.habits[0].status).toBe("Completed");
    expect(result.habits[0].completeNote).toBe("Passed the exam.");
    expect(result.habits[0].proofUrl).toBe("https://example.com/result");
  });

  it("marks an anchored end before the deadline as Failed", async () => {
    const start = startEntry("Write every morning", "2027-12-19");
    const startHash = hashEntry(start);
    const end: EndEntry = { type: "end", prev: startHash, reason: "Stopping early." };
    const endHash = hashEntry(end);
    const result = await verifyHabits({
      habitsJson: file([start, end]),
      transactions: [
        tx({ txid: "11".repeat(32), payload: `SV1:S:${startHash}`, height: 10 }),
        tx({
          txid: "33".repeat(32),
          payload: `SV1:E:${endHash}`,
          payments: [{ address: CHARITY, value: 300000 }],
          height: 12,
        }),
      ],
      now: NOW,
    });
    expect(result.habits[0].status).toBe("Failed");
    expect(result.habits[0].reason).toBe("Stopping early.");
  });

  it("marks an anchored end after the deadline as Failed", async () => {
    const start = startEntry("Write every morning", "2026-12-18");
    const startHash = hashEntry(start);
    const end: EndEntry = { type: "end", prev: startHash, reason: "Admitting this after the date." };
    const endHash = hashEntry(end);
    const result = await verifyHabits({
      habitsJson: file([start, end]),
      transactions: [
        tx({ txid: "11".repeat(32), payload: `SV1:S:${startHash}`, height: 10 }),
        tx({
          txid: "33".repeat(32),
          payload: `SV1:E:${endHash}`,
          payments: [{ address: CHARITY, value: 300000 }],
          height: 12,
        }),
      ],
      now: NOW,
    });
    expect(result.habits[0].status).toBe("Failed");
    expect(result.habits[0].reason).toBe("Admitting this after the date.");
  });

  it("marks an anchored end without until as Ended", async () => {
    const start: StartEntry = {
      type: "start",
      rule: "Write every morning",
      change_sats: 200000,
      end_sats: 300000,
      change_payees: { charity: CHARITY },
      end_payees: { charity: CHARITY },
    };
    const startHash = hashEntry(start);
    const end: EndEntry = { type: "end", prev: startHash, reason: "Moving the practice offline." };
    const endHash = hashEntry(end);
    const result = await verifyHabits({
      habitsJson: file([start, end]),
      transactions: [
        tx({ txid: "11".repeat(32), payload: `SV1:S:${startHash}`, height: 10 }),
        tx({
          txid: "33".repeat(32),
          payload: `SV1:E:${endHash}`,
          payments: [{ address: CHARITY, value: 300000 }],
          height: 12,
        }),
      ],
      now: NOW,
    });
    expect(result.habits[0].status).toBe("Ended");
    expect(result.habits[0].until).toBeNull();
  });
});

describe("INIT URL resolution", () => {
  it("uses the latest valid INIT URL and ignores a spoofed INIT", async () => {
    const start = startEntry("Stretch");
    const hash = hashEntry(start);
    const habits = file([start]);
    const fetched: string[] = [];

    const result = await verifyHabits({
      address: ADDRESS,
      network: "testnet4",
      transactions: [
        tx({
          txid: "01".repeat(32),
          payload: "SV1:INIT:https://example.com/old.json",
          height: 5,
        }),
        tx({
          txid: "02".repeat(32),
          sender: OTHER,
          payload: "SV1:INIT:https://evil.example/commitments.json",
          height: 9,
        }),
        tx({
          txid: "03".repeat(32),
          payload: "SV1:INIT:https://example.com/commitments.json",
          height: 8,
        }),
        tx({ txid: "04".repeat(32), payload: `SV1:S:${hash}`, height: 10 }),
      ],
      fetchImpl: async (input) => {
        fetched.push(String(input));
        return new Response(JSON.stringify(habits), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      },
      now: NOW,
    });

    expect(fetched).toEqual(["https://example.com/commitments.json"]);
    expect(result.init?.url).toBe("https://example.com/commitments.json");
    expect(result.habits[0].status).toBe("Active");
    expect(result.sourceUrl).toBe("https://example.com/commitments.json");
  });
});

describe("loose ends", () => {
  it("flags an on-chain hash that is missing from the JSON file", async () => {
    const start = startEntry("Keep the published rule");
    const hash = hashEntry(start);
    const deleted = hashEntry(startEntry("Deleted rule"));
    const result = await verifyHabits({
      habitsJson: file([start]),
      transactions: [
        tx({ txid: "11".repeat(32), payload: `SV1:S:${hash}`, height: 10 }),
        tx({ txid: "66".repeat(32), payload: `SV1:S:${deleted}`, height: 11 }),
      ],
      now: NOW,
    });

    expect(result.looseEnds).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "Loose end (missing from file)",
          hash: deleted,
        }),
      ]),
    );
  });

  it("flags a deleted change as missing from the file without guessing its payment", async () => {
    const start = startEntry("Read 20 pages");
    const startHash = hashEntry(start);
    const change: ChangeEntry = {
      type: "change",
      prev: startHash,
      rule: "Read 5 pages",
      change_sats: 200000,
      end_sats: 300000,
      change_payees: { charity: CHARITY },
      end_payees: { charity: CHARITY },
      until: "2027-12-19",
    };
    const changeHash = hashEntry(change);

    const result = await verifyHabits({
      habitsJson: file([start]),
      transactions: [
        tx({ txid: "11".repeat(32), payload: `SV1:S:${startHash}`, height: 10 }),
        tx({
          txid: "77".repeat(32),
          payload: `SV1:C:${changeHash}`,
          payments: [{ address: CHARITY, value: 1000 }],
          height: 12,
        }),
      ],
      now: NOW,
    });

    const kinds = result.looseEnds.map((item) => item.kind);
    expect(kinds).toEqual(["Loose end (missing from file)"]);
    expect(result.habits[0].status).toBe("Active");
    expect(result.habits[0].rule).toBe("Read 20 pages");
  });

  it("flags a deleted change as missing from the file when several habits are open", async () => {
    const first = startEntry("Walk");
    const second = startEntry("Read 20 pages");
    const firstHash = hashEntry(first);
    const secondHash = hashEntry(second);
    const deletedChange: ChangeEntry = {
      type: "change",
      prev: secondHash,
      rule: "Read 5 pages",
      change_sats: 200000,
      end_sats: 300000,
      change_payees: { charity: CHARITY },
      end_payees: { charity: CHARITY },
      until: "2027-12-19",
    };
    const deletedHash = hashEntry(deletedChange);

    const result = await verifyHabits({
      habitsJson: file([first, second]),
      transactions: [
        tx({ txid: "11".repeat(32), payload: `SV1:S:${firstHash}`, height: 10 }),
        tx({ txid: "12".repeat(32), payload: `SV1:S:${secondHash}`, height: 11 }),
        tx({
          txid: "77".repeat(32),
          payload: `SV1:C:${deletedHash}`,
          payments: [{ address: CHARITY, value: 25000 }],
          height: 12,
        }),
      ],
      now: NOW,
    });

    expect(result.looseEnds.map((item) => item.kind)).toEqual(["Loose end (missing from file)"]);
    expect(result.looseEnds[0]?.hash).toBe(deletedHash);
  });

  it("shows a file entry with no matching anchor as an unanchored draft", async () => {
    const start = startEntry("Draft only");
    const result = await verifyHabits({
      habitsJson: file([start]),
      transactions: [],
      now: NOW,
    });
    expect(result.habits[0].status).toBe("Unanchored draft");
    expect(result.unanchoredDrafts[0].status).toBe("Unanchored draft");
  });
});
