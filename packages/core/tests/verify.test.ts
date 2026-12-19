import { describe, expect, it } from "vitest";
import { hashEntry } from "../src/hash";
import { verifyHabits } from "../src/verify";
import type { HabitsFile, StartEntry, ChangeEntry, EndEntry } from "../src/types";
import { ADDRESS, CHARITY, OTHER, tx } from "./helpers";

const NOW = new Date("2026-12-19T12:00:00Z");

function startEntry(rule: string, until = "2027-12-19"): StartEntry {
  return {
    type: "start",
    rule,
    change_sats: 200000,
    end_sats: 300000,
    charity: CHARITY,
    until,
  };
}

function file(entries: HabitsFile["entries"], updates: HabitsFile["updates"] = []): HabitsFile {
  return {
    version: "HP1",
    network: "testnet4",
    btc: ADDRESS,
    profile: { name: "Demo", website: "https://example.com" },
    entries,
    updates,
  };
}

describe("start / change / end chains", () => {
  it("verifies an anchored start as Active and attaches updates", async () => {
    const start = startEntry("Run 5 km before breakfast");
    const hash = hashEntry(start);
    const result = await verifyHabits({
      habitsJson: file([start], [
        {
          entry_hash: hash,
          date: "2026-12-20",
          note: "Ran the river loop.",
          proof_url: "https://example.com/proof/1",
        },
      ]),
      transactions: [tx({ txid: "aa".repeat(32), payload: `HP1:S:${hash}`, height: 10 })],
      now: NOW,
    });

    expect(result.errors).toEqual([]);
    expect(result.habits).toHaveLength(1);
    expect(result.habits[0].status).toBe("Active");
    expect(result.habits[0].updates).toHaveLength(1);
    expect(result.habits[0].updates[0].note).toBe("Ran the river loop.");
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
      charity: CHARITY,
      until: "2027-12-19",
    };
    const changeHash = hashEntry(change);

    const paid = await verifyHabits({
      habitsJson: file([start, change]),
      transactions: [
        tx({ txid: "11".repeat(32), payload: `HP1:S:${startHash}`, height: 10 }),
        tx({
          txid: "22".repeat(32),
          payload: `HP1:C:${changeHash}`,
          payments: [{ address: CHARITY, value: 200000 }],
          height: 11,
        }),
      ],
      now: NOW,
    });

    expect(paid.habits[0].status).toBe("Changed");
    expect(paid.habits[0].rule).toBe("No alcohol on weekdays");
    expect(paid.looseEnds).toEqual([]);

    const underpaid = await verifyHabits({
      habitsJson: file([start, change]),
      transactions: [
        tx({ txid: "11".repeat(32), payload: `HP1:S:${startHash}`, height: 10 }),
        tx({
          txid: "22".repeat(32),
          payload: `HP1:C:${changeHash}`,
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
        tx({ txid: "11".repeat(32), payload: `HP1:S:${startHash}`, height: 10 }),
        tx({
          txid: "33".repeat(32),
          payload: `HP1:E:${endHash}`,
          payments: [
            { address: CHARITY, value: 100000 },
            { address: CHARITY, value: 200000 },
          ],
          height: 12,
        }),
      ],
      now: NOW,
    });

    expect(result.habits[0].status).toBe("Ended");
    expect(result.habits[0].reason).toBe("Moving the practice offline.");
    expect(result.ok).toBe(true);
  });
});

describe("sender spoofing", () => {
  it("ignores HP1 payloads from transactions that do not spend btc", async () => {
    const start = startEntry("Meditate");
    const hash = hashEntry(start);
    const result = await verifyHabits({
      habitsJson: file([start]),
      transactions: [
        tx({
          txid: "44".repeat(32),
          sender: OTHER,
          payload: `HP1:S:${hash}`,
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

describe("until completion", () => {
  it("marks an anchored start Completed after its until date in UTC", async () => {
    const start = startEntry("Daily pages", "2026-12-18");
    const hash = hashEntry(start);
    const result = await verifyHabits({
      habitsJson: file([start]),
      transactions: [tx({ txid: "55".repeat(32), payload: `HP1:S:${hash}`, height: 10 })],
      now: NOW,
    });
    expect(result.habits[0].status).toBe("Completed");
  });

  it("keeps a habit Active on the until date itself", async () => {
    const start = startEntry("Daily pages", "2026-12-19");
    const hash = hashEntry(start);
    const result = await verifyHabits({
      habitsJson: file([start]),
      transactions: [tx({ txid: "55".repeat(32), payload: `HP1:S:${hash}`, height: 10 })],
      now: NOW,
    });
    expect(result.habits[0].status).toBe("Active");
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
          payload: "HP1:INIT:https://example.com/old.json",
          height: 5,
        }),
        tx({
          txid: "02".repeat(32),
          sender: OTHER,
          payload: "HP1:INIT:https://evil.example/habits.json",
          height: 9,
        }),
        tx({
          txid: "03".repeat(32),
          payload: "HP1:INIT:https://example.com/habits.json",
          height: 8,
        }),
        tx({ txid: "04".repeat(32), payload: `HP1:S:${hash}`, height: 10 }),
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

    expect(fetched).toEqual(["https://example.com/habits.json"]);
    expect(result.init?.url).toBe("https://example.com/habits.json");
    expect(result.habits[0].status).toBe("Active");
    expect(result.sourceUrl).toBe("https://example.com/habits.json");
  });
});

describe("loose ends", () => {
  it("flags an on-chain hash that is missing from habits.json", async () => {
    const start = startEntry("Keep the published rule");
    const hash = hashEntry(start);
    const deleted = hashEntry(startEntry("Deleted rule"));
    const result = await verifyHabits({
      habitsJson: file([start]),
      transactions: [
        tx({ txid: "11".repeat(32), payload: `HP1:S:${hash}`, height: 10 }),
        tx({ txid: "66".repeat(32), payload: `HP1:S:${deleted}`, height: 11 }),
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

  it("flags a deleted change that also underpaid the previous charity", async () => {
    const start = startEntry("Read 20 pages");
    const startHash = hashEntry(start);
    const change: ChangeEntry = {
      type: "change",
      prev: startHash,
      rule: "Read 5 pages",
      change_sats: 200000,
      end_sats: 300000,
      charity: CHARITY,
      until: "2027-12-19",
    };
    const changeHash = hashEntry(change);

    const result = await verifyHabits({
      habitsJson: file([start]),
      transactions: [
        tx({ txid: "11".repeat(32), payload: `HP1:S:${startHash}`, height: 10 }),
        tx({
          txid: "77".repeat(32),
          payload: `HP1:C:${changeHash}`,
          payments: [{ address: CHARITY, value: 1000 }],
          height: 12,
        }),
      ],
      now: NOW,
    });

    const kinds = result.looseEnds.map((item) => item.kind);
    expect(kinds).toContain("Loose end (missing from file)");
    expect(kinds).toContain("Loose end (unpaid or underpaid penalty)");
    expect(result.habits[0].status).toBe("Active");
    expect(result.habits[0].rule).toBe("Read 20 pages");
  });

  it("flags an underpaid deleted change even when several habits are open", async () => {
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
      charity: CHARITY,
      until: "2027-12-19",
    };
    const deletedHash = hashEntry(deletedChange);

    const result = await verifyHabits({
      habitsJson: file([first, second]),
      transactions: [
        tx({ txid: "11".repeat(32), payload: `HP1:S:${firstHash}`, height: 10 }),
        tx({ txid: "12".repeat(32), payload: `HP1:S:${secondHash}`, height: 11 }),
        tx({
          txid: "77".repeat(32),
          payload: `HP1:C:${deletedHash}`,
          payments: [{ address: CHARITY, value: 25000 }],
          height: 12,
        }),
      ],
      now: NOW,
    });

    const unpaid = result.looseEnds.find((item) => item.kind === "Loose end (unpaid or underpaid penalty)");
    expect(result.looseEnds.some((item) => item.kind === "Loose end (missing from file)")).toBe(true);
    expect(unpaid?.paidSats).toBe(25000);
    expect(unpaid?.requiredSats).toBe(200000);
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
