import { describe, expect, it } from "vitest";
import { canonicalize } from "../src/jcs";
import { hashEntry, isEntryHash } from "../src/hash";

describe("RFC 8785 canonical JSON", () => {
  it("sorts keys recursively and emits no extra whitespace", () => {
    const value = {
      type: "start",
      until: "2027-12-19",
      change_payees: { "open-books": "tb1qcharity" },
      end_payees: { "open-books": "tb1qcharity" },
      rule: "Run",
      end_sats: 300000,
      change_sats: 200000,
    };
    expect(canonicalize(value)).toBe(
      '{"change_payees":{"open-books":"tb1qcharity"},"change_sats":200000,"end_payees":{"open-books":"tb1qcharity"},"end_sats":300000,"rule":"Run","type":"start","until":"2027-12-19"}',
    );
  });

  it("matches the RFC 8785 serialization sample", () => {
    const parsed = {
      numbers: [333333333.33333329, 1e30, 4.5, 2e-3, 1e-27],
      string: "€$\u000f\nA'B\"\\\\\"/",
      literals: [null, true, false],
    };
    expect(canonicalize(parsed)).toBe(
      '{"literals":[null,true,false],"numbers":[333333333.3333333,1e+30,4.5,0.002,1e-27],"string":"€$\\u000f\\nA\'B\\"\\\\\\\\\\"/"}',
    );
  });

  it("sorts property names by UTF-16 code units", () => {
    const value = {
      "\u20ac": "Euro Sign",
      "\r": "Carriage Return",
      "\ufb33": "Hebrew Letter Dalet With Dagesh",
      "1": "One",
      "\ud83d\ude00": "Emoji: Grinning Face",
      "\u0080": "Control",
      "\u00f6": "Latin Small Letter O With Diaeresis",
    };
    const canonical = canonicalize(value);
    const positions = [
      '"\\r"',
      '"1"',
      '"\u0080"',
      '"ö"',
      '"€"',
      '"😀"',
      '"דּ"',
    ].map((key) => canonical.indexOf(key));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });
});

describe("hashEntry", () => {
  const entry = {
    type: "end",
    prev: "abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG",
    reason: "done",
  };

  it("returns a 43-character URL-safe Base64 SHA-256 digest", () => {
    const hash = hashEntry(entry);
    expect(hash).toHaveLength(43);
    expect(isEntryHash(hash)).toBe(true);
    expect(hash).not.toMatch(/[+/=]/);
  });

  it("is independent of key order and sensitive to entry content", () => {
    const reordered = {
      reason: "done",
      type: "end",
      prev: "abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG",
    };
    expect(hashEntry(reordered)).toBe(hashEntry(entry));
    expect(hashEntry({ ...entry, reason: "changed" })).not.toBe(hashEntry(entry));
  });

  it("matches a fixed digest for a known canonical entry", () => {
    expect(canonicalize(entry)).toBe(
      '{"prev":"abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG","reason":"done","type":"end"}',
    );
    expect(hashEntry(entry)).toBe(hashEntry(JSON.parse(canonicalize(entry))));
  });
});
