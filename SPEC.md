# Satoshi Vow Protocol SV1

Satoshi Vow is a public, append-only record of personal habit commitments. A person publishes a JSON file at a public URL, anchors each commitment on Bitcoin with a short `OP_RETURN` payload, and anyone can verify the record with only public data.

This document is the SV1 specification. The verifier in this repository is strictly read-only. It never handles private keys, signing, or wallet secrets.

## 1. Protocol tag

Every SV1 document and every SV1 on-chain payload uses the tag `SV1`.

## 2. JSON file

The filename is free. A Satoshi Vow record is a JSON object:

```json
{
  "version": "SV1",
  "network": "testnet4",
  "btc": "<bitcoin address>",
  "profile": { "name": "...", "website": "..." },
  "entries": []
}
```

| Field | Rule |
| --- | --- |
| `version` | Must be the string `SV1`. |
| `network` | `testnet4` or `mainnet`. |
| `btc` | The Bitcoin address that must appear as a spender of every valid SV1 action. |
| `profile.name` | Display name. |
| `profile.website` | Public website URL, or an empty string. |
| `entries` | Ordered list of habit events. |

### 2.1 Entry types

**Start**

```json
{
  "type": "start",
  "title": "Daily walk",
  "rule": "...",
  "change_sats": 200000,
  "end_sats": 300000,
  "change_payees": {
    "against-malaria-foundation": "<btc address>",
    "opposed-cause": "<btc address>"
  },
  "end_payees": {
    "against-malaria-foundation": "<btc address>"
  },
  "until": "2027-12-19"
}
```

**Change**

```json
{
  "type": "change",
  "prev": "<43-char-hash>",
  "title": "Daily walk",
  "rule": "...",
  "change_sats": 200000,
  "end_sats": 300000,
  "change_payees": {
    "against-malaria-foundation": "<btc address>",
    "opposed-cause": "<btc address>"
  },
  "end_payees": {
    "against-malaria-foundation": "<btc address>"
  },
  "until": "2027-12-19"
}
```

**End**

```json
{
  "type": "end",
  "prev": "<43-char-hash>",
  "reason": "..."
}
```

**Complete**

```json
{
  "type": "complete",
  "prev": "<43-char-hash>",
  "note": "...",
  "proof_url": "https://..."
}
```

Rules:

- `rule` and `reason` are non-empty strings.
- `title` is optional on `start` and `change` entries. When present, it is a plain-text string, already trimmed, 1–80 characters, with no line breaks. It is part of the entry, so it is included in the entry hash. Entries without `title` stay valid, and their hashes do not change.
- On a `change` entry, a present `title` replaces the habit's title. An omitted `title` keeps the previous title.
- `complete` and `end` entries do not take a `title`.
- A viewer shows the current title. If a habit has none, it falls back to the first sentence of the rule, truncated to about 80 characters.
- `change_sats` and `end_sats` are integers greater than or equal to 0.
- `change_payees` and `end_payees` are objects that map a payee name to a Bitcoin address. Each object must contain at least one payee. Names are non-empty strings. A payee may be a charity, an anti-charity, a friend, or any other recipient.
- `until` is optional. When present, it is a UTC calendar date, `YYYY-MM-DD`. A habit with `until` is a commitment with a deadline. After that date, if the person has not anchored an `end`, the habit is `Completed`. Silence means success, and honesty is the person's responsibility. A habit without `until` stays open until it is completed or ended.
- `prev` is the 43-character SV1 hash of the entry this event continues.
- A `start` opens a habit. A `change` replaces the active terms of the habit named by `prev`. An `end` closes the habit named by `prev`. A `complete` is optional and marks the habit named by `prev` as done.
- `prev` must name a `start` or `change` entry. It must not name an `end` or a `complete`.
- On `complete`, `note` and `proof_url` are optional. Omit an empty field rather than writing an empty string. `proof_url`, when present, must be an `http` or `https` URL.
- SV1 cannot prove what happened in the real world. After `until` passes, a missing `end` is treated as success. A `complete` entry is the person's public claim, used to finish early or to attach proof. `proof_url` is optional supporting evidence, such as a public post.

## 3. Canonical hashing

Each object in `entries` is hashed on its own.

1. Serialize the entry as RFC 8785 JSON Canonicalization Scheme (JCS): object keys sorted recursively by UTF-16 code units, no insignificant whitespace, ECMAScript serialization of strings and numbers.
2. Encode that serialization as UTF-8.
3. Compute SHA-256 of those bytes.
4. Encode the 32-byte digest as URL-safe Base64 without `=` padding (`+` becomes `-`, `/` becomes `_`, strip `=`).

The result is exactly 43 ASCII characters from the alphabet `A–Z a–z 0–9 - _`.

`profile` and the surrounding JSON object are not part of an entry hash. Optional fields such as `title` are hashed when they are present on the entry.

## 4. On-chain payloads

SV1 actions are UTF-8 `OP_RETURN` payloads of at most 80 bytes.

| Payload | Meaning |
| --- | --- |
| `SV1:INIT:<url>` | Bind the spending address to a JSON file URL. |
| `SV1:S:<43-char-hash>` | Anchor a `start` entry. |
| `SV1:C:<43-char-hash>` | Anchor a `change` entry. |
| `SV1:E:<43-char-hash>` | Anchor an `end` entry. |
| `SV1:D:<43-char-hash>` | Anchor a `complete` entry. |

`<url>` is the remainder of the `INIT` payload and must be an absolute `http` or `https` URL. Because the whole payload is at most 80 bytes, the URL is at most 71 bytes.

A payload that is longer than 80 bytes, is not valid UTF-8, or does not match one of these forms is ignored.

### 4.1 Latest `INIT` wins

When a verifier looks up a Bitcoin address, it collects every valid `SV1:INIT:<url>` transaction spent by that address and uses the latest one. Order is:

1. Confirmed transactions before unconfirmed transactions.
2. Confirmed transactions by ascending block height.
3. Transactions in the same confirmation state, then by transaction id, for a stable result.

### 4.2 Sender check

An `OP_RETURN` counts as a valid SV1 action only when the claimed address appears in at least one input:

```text
vin[].prevout.scriptpubkey_address === btc
```

A transaction that carries an SV1 payload but does not spend from `btc` is ignored. It does not anchor an entry and it does not create an on-chain mismatch.

### 4.3 Payment

The transaction that anchors a `start` or a `complete` does not need to make a payment.

A `change` or an `end` counts only when that same transaction also pays a payee committed by the previous entry. The previous entry is the one named by `prev`.

- For `SV1:C:<hash>`, the previous entry is the entry named by that change's `prev`. The transaction must pay at least that previous entry's `change_sats` to one address listed in that previous entry's `change_payees`.
- For `SV1:E:<hash>`, the previous entry is the entry named by that end's `prev`. The transaction must pay at least that previous entry's `end_sats` to one address listed in that previous entry's `end_payees`.

Payment to one address is the sum of `vout[].value` for outputs whose `scriptpubkey_address` equals that address. The full required amount must reach a single listed payee. Amounts sent to different listed payees are not added together. The anchoring transaction and the payment are one atomic check: a later payment does not repair an underpaid anchor.

The rule text may say which named payee should receive a change or end payment. The verifier checks only that one listed payee received the required amount. A reader can compare the rule, the named payees, and the chain.

### 4.4 File and chain

A valid on-chain `C` or `E` hash that is missing from the JSON file is a mismatch. The published file is incomplete, or an earlier change or end has been removed. The missing entry does not become the habit's current rule. The habit shown to a reader still follows the entries that remain in the file. The person must add the missing entry to the file before that change or end can count as the current commitment.

This also covers a rewritten history. A later change can point `prev` at an earlier start or change and omit an intermediate change from the file. The omitted on-chain hash is still a mismatch.

The missing-file mismatch is enough to show that the published record is wrong. The verifier reports that mismatch and leaves the payment unchecked, because the missing entry's `prev` is unknown.

## 5. Habit status

A habit is the chain that begins at a `start` and continues through `change` and `end` entries whose `prev` links to the current tip.

| Status | Meaning |
| --- | --- |
| `Active` | The tip is an anchored `start` or `change`, the habit was not completed or ended, and `until` is absent or has not passed. |
| `Completed` | Either the tip is an anchored `complete`, or the tip is an anchored `start` or `change` with `until`, the UTC calendar date is after `until`, and the habit has no anchored `end`. No penalty payment is required. |
| `Failed` | The tip is an anchored `end` whose payment met the previous entry's `end_sats`, and the habit's current terms include `until`. This applies whether the `end` was anchored before or after the `until` date. |
| `Ended` | The tip is an anchored `end` whose payment met the previous entry's `end_sats`, and the habit's current terms have no `until`. |
| `Unanchored draft` | An entry in the JSON file has no matching on-chain anchor from `btc`. |

`until` is inclusive. A habit whose `until` is today, in UTC, is still `Active`. On the following UTC date, if the habit has no anchored `end`, status is `Completed`. Silence means success. Honesty is the person's responsibility: if the commitment was not kept, the person is expected to anchor an `end`.

A `complete` is optional. An anchored `complete` marks the habit `Completed` immediately, including before the deadline, so the person can finish early or attach proof. A `complete` still requires no payment.

An anchored `end` after the deadline is a late honest admission. It overrides the assumed success and sets status to `Failed`.

A habit whose tip is an anchored `change` stays `Active` until `until` passes, unless it is completed or ended. The change history can be shown separately. An anchored `change` or `end` whose payment is short does not advance the habit. The attempt is reported as an on-chain mismatch.

## 6. On-chain mismatches

| Flag | When |
| --- | --- |
| `Commitment missing from file` | A valid on-chain `S`, `C`, `E`, or `D` hash is not present in the JSON file. |
| `Payment missing or short` | A valid on-chain `C` or `E` whose matching entry is in the JSON file did not pay at least the required sats to one of the previous entry's listed payees. |
| `Unanchored draft` | An entry in the JSON file has no matching valid on-chain anchor. |

A deleted rule is the missing-from-file case: the chain still shows the hash after the file no longer contains it.

## 7. Verification inputs

A verifier accepts any of:

- A JSON file URL.
- A Bitcoin address, resolved through the latest valid `SV1:INIT:<url>`.
- An already loaded JSON object and, optionally, an already loaded transaction list.

Network defaults follow the file. Address lookup defaults to `mainnet` unless the caller selects `testnet4`. Chain data comes from an Esplora-compatible API:

- `mainnet`: `https://mempool.space/api`, with fallback `https://blockstream.info/api`
- `testnet4`: `https://mempool.space/testnet4/api`
- Any custom Esplora base URL

## 8. What SV1 does not do

SV1 does not custody funds, sign transactions, or prove that a habit was kept in the real world. After `until` passes, silence is treated as success, and honesty is the person's responsibility. A `complete` entry and optional `proof_url` are the person's own claims. The chain proves that `btc` published a hash, and that a change or end paid the amount committed by the previous entry to one of that entry's listed payees.
