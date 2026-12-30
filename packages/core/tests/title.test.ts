import { describe, expect, it } from "vitest";
import { hashEntry } from "../src/hash";
import { HabitsSchemaError, parseHabitsFile } from "../src/schema";
import { fallbackTitleFromRule, habitDisplayTitle } from "../src/title";
import { verifyHabits } from "../src/verify";
import type { ChangeEntry, HabitsFile, StartEntry } from "../src/types";
import { ADDRESS, CHARITY, tx } from "./helpers";

const NOW = new Date("2026-12-19T12:00:00Z");

const LIVE_WALK_ENTRY: StartEntry = {
  type: "start",
  rule: "Every day that I'm at home in my daily routine I go for a walk for at least 15 minutes, not counting my morning walk.\n\nIf I change this habit to make it harder, I pay the change amount to Tor Project.\nIf I change this habit to make it easier, I pay the change amount to EFF.\nIf I end this habit, I pay the end amount to Tor Project.",
  change_sats: 10000,
  end_sats: 10000,
  change_payees: {
    eff: "3LTu6uavQ4A3kgDauZipyGqcHQEUSVe2so",
    "tor-project": "bc1qtt04zfgjxg7lpqhk9vk8hnmnwf88ucwww5arsd",
  },
  end_payees: {
    "tor-project": "bc1qtt04zfgjxg7lpqhk9vk8hnmnwf88ucwww5arsd",
  },
};

const LIVE_WALK_HASH = "GBU_o3WnHCjH8Smyp7QNLUq0Sua4Us3D_03ajZWoGkk";

function startEntry(rule: string, title?: string): StartEntry {
  const entry: StartEntry = {
    type: "start",
    rule,
    change_sats: 200000,
    end_sats: 300000,
    change_payees: { charity: CHARITY },
    end_payees: { charity: CHARITY },
    until: "2027-12-19",
  };
  if (title !== undefined) entry.title = title;
  return entry;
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

function issuesOf(input: unknown): string[] {
  try {
    parseHabitsFile(input);
    return [];
  } catch (error) {
    if (error instanceof HabitsSchemaError) return error.issues;
    throw error;
  }
}

describe("habit titles", () => {
  it("keeps the anchored untitled entry hash unchanged", () => {
    expect(hashEntry(LIVE_WALK_ENTRY)).toBe(LIVE_WALK_HASH);
    const parsed = parseHabitsFile({
      version: "SV1",
      network: "mainnet",
      btc: "bc1q3pldw0j094vxwe295tdpm7ty0m04mf36al5kcu",
      profile: { name: "Andreas Larsson", website: "https://andreas-larsson.se" },
      entries: [LIVE_WALK_ENTRY],
    });
    expect(hashEntry(parsed.entries[0])).toBe(LIVE_WALK_HASH);
    expect(parsed.entries[0]).not.toHaveProperty("title");
  });

  it("still verifies the untitled live walk entry as Active", async () => {
    const result = await verifyHabits({
      habitsJson: {
        version: "SV1",
        network: "mainnet",
        btc: "bc1q3pldw0j094vxwe295tdpm7ty0m04mf36al5kcu",
        profile: { name: "Andreas Larsson", website: "https://andreas-larsson.se" },
        entries: [LIVE_WALK_ENTRY],
      },
      transactions: [
        tx({
          txid: "aa".repeat(32),
          sender: "bc1q3pldw0j094vxwe295tdpm7ty0m04mf36al5kcu",
          payload: `SV1:S:${LIVE_WALK_HASH}`,
          height: 10,
        }),
      ],
      now: NOW,
    });

    expect(hashEntry(LIVE_WALK_ENTRY)).toBe(LIVE_WALK_HASH);
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.habits[0]?.id).toBe(LIVE_WALK_HASH);
    expect(result.habits[0]?.status).toBe("Active");
    expect(result.habits[0]?.title).toBeNull();
    expect(result.habits[0]?.until).toBeNull();
  });

  it("includes title in the entry hash", () => {
    const untitled = startEntry("Walk outside for 30 minutes before noon.");
    const titled = startEntry("Walk outside for 30 minutes before noon.", "Daily walk");
    expect(hashEntry(titled)).not.toBe(hashEntry(untitled));
    expect(hashEntry({ ...titled, title: "Evening walk" })).not.toBe(hashEntry(titled));
  });

  it("verifies an anchored start that has a title", async () => {
    const start = startEntry("Walk outside for 30 minutes before noon.", "Daily walk");
    const hash = hashEntry(start);
    const result = await verifyHabits({
      habitsJson: file([start]),
      transactions: [tx({ txid: "aa".repeat(32), payload: `SV1:S:${hash}`, height: 10 })],
      now: NOW,
    });

    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.habits[0]?.status).toBe("Active");
    expect(result.habits[0]?.title).toBe("Daily walk");
    expect(result.habits[0]?.rule).toBe("Walk outside for 30 minutes before noon.");
  });

  it("replaces the habit title when a paid change includes a title", async () => {
    const start = startEntry("No alcohol", "No alcohol");
    const startHash = hashEntry(start);
    const change: ChangeEntry = {
      type: "change",
      prev: startHash,
      title: "Weekday sobriety",
      rule: "No alcohol on weekdays",
      change_sats: 150000,
      end_sats: 250000,
      change_payees: { charity: CHARITY },
      end_payees: { charity: CHARITY },
    };
    const changeHash = hashEntry(change);

    const result = await verifyHabits({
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

    expect(result.habits[0]?.title).toBe("Weekday sobriety");
    expect(result.habits[0]?.rule).toBe("No alcohol on weekdays");
  });

  it("keeps the previous title when a paid change omits title", async () => {
    const start = startEntry("No alcohol", "No alcohol");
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

    const result = await verifyHabits({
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

    expect(result.habits[0]?.title).toBe("No alcohol");
    expect(result.habits[0]?.rule).toBe("No alcohol on weekdays");
  });

  it("rejects empty, oversized, newline, untrimmed, and non-string titles", () => {
    const base = startEntry("Walk");
    const cases: Array<[unknown, string]> = [
      ["", "1 to 80"],
      ["   ", "trimmed"],
      [" Daily walk", "trimmed"],
      ["Daily walk ", "trimmed"],
      ["a".repeat(81), "1 to 80"],
      ["Daily\nwalk", "line breaks"],
      ["Daily\rwalk", "line breaks"],
      [12, "must be a string"],
      [null, "must be a string"],
      [{ text: "Daily walk" }, "must be a string"],
    ];

    for (const [title, snippet] of cases) {
      const issues = issuesOf(file([{ ...base, title } as unknown as StartEntry]));
      expect(issues.some((issue) => issue.includes("title") && issue.includes(snippet))).toBe(true);
    }
  });

  it("accepts a title of exactly 80 characters", () => {
    const title = "a".repeat(80);
    const parsed = parseHabitsFile(file([startEntry("Walk", title)]));
    expect(parsed.entries[0]).toMatchObject({ title });
  });

  it("rejects a title on complete and end entries", () => {
    const start = startEntry("Walk", "Daily walk");
    const startHash = hashEntry(start);
    const endIssues = issuesOf(
      file([
        start,
        { type: "end", prev: startHash, reason: "Stopping.", title: "Nope" } as unknown as HabitsFile["entries"][number],
      ]),
    );
    const completeIssues = issuesOf(
      file([
        start,
        {
          type: "complete",
          prev: startHash,
          title: "Nope",
        } as unknown as HabitsFile["entries"][number],
      ]),
    );
    expect(endIssues.some((issue) => issue.includes("title is only allowed on start and change"))).toBe(true);
    expect(completeIssues.some((issue) => issue.includes("title is only allowed on start and change"))).toBe(
      true,
    );
  });

  it("falls back to the first sentence of the rule when a habit has no title", () => {
    expect(habitDisplayTitle(null, "Walk outside for 30 minutes before noon. Then stretch.")).toBe(
      "Walk outside for 30 minutes before noon.",
    );
    expect(
      habitDisplayTitle(
        null,
        "Every day that I'm at home in my daily routine I go for a walk for at least 15 minutes, not counting my morning walk.\n\nIf I change this habit...",
      ),
    ).toBe("Every day that I'm at home in my daily routine I go for a walk for at least 15…");
    expect(habitDisplayTitle("Daily walk", "Long rule.")).toBe("Daily walk");
    const long = `${"Walk ".repeat(30)}now.`;
    expect(fallbackTitleFromRule(long).length).toBeLessThanOrEqual(80);
    expect(fallbackTitleFromRule(long).endsWith("…")).toBe(true);
  });
});
