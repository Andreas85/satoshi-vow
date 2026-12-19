# HabitProof Protocol HP1

HabitProof is a public, append-only record of personal habit commitments. A person publishes a `habits.json` file, anchors each commitment on Bitcoin with a short `OP_RETURN` payload, and anyone can verify the record with only public data.

This document is the HP1 specification. The verifier in this repository is strictly read-only. It never handles private keys, signing, or wallet secrets.

## 1. Protocol tag

Every HP1 document and every HP1 on-chain payload uses the tag `HP1`.

## 2. `habits.json`

A HabitProof record is a JSON object:

```json
{
  "version": "HP1",
  "network": "testnet4",
  "btc": "<bitcoin address>",
  "profile": { "name": "...", "website": "..." },
  "entries": [],
  "updates": []
}
```

| Field | Rule |
| --- | --- |
| `version` | Must be the string `HP1`. |
| `network` | `testnet4` or `mainnet`. |
| `btc` | The Bitcoin address that must appear as a spender of every valid HP1 action. |
| `profile.name` | Display name. |
| `profile.website` | Public website URL, or an empty string. |
| `entries` | Ordered list of habit events. |
| `updates` | Optional off-chain proof notes attached to an entry hash. |

### 2.1 Entry types

**Start**

```json
{
  "type": "start",
  "rule": "...",
  "change_sats": 200000,
  "end_sats": 300000,
  "charity": "<charity btc address>",
  "until": "2027-12-19"
}
```

**Change**

```json
{
  "type": "change",
  "prev": "<43-char-hash>",
  "rule": "...",
  "change_sats": 200000,
  "end_sats": 300000,
  "charity": "<charity btc address>",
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

Rules:

- `rule` and `reason` are non-empty strings.
- `change_sats` and `end_sats` are integers greater than or equal to 0.
- `charity` is a Bitcoin address.
- `until` is a UTC calendar date, `YYYY-MM-DD`.
- `prev` is the 43-character HP1 hash of the entry this event continues.
- A `start` opens a habit. A `change` replaces the active terms of the habit named by `prev`. An `end` closes the habit named by `prev`.
- `prev` must name a `start` or `change` entry. It must not name an `end`.

### 2.2 Updates

```json
{
  "entry_hash": "<43-char-hash>",
  "date": "2026-12-20",
  "note": "...",
  "proof_url": "https://..."
}
```

Updates are not hashed and are not written on chain. A verifier attaches each update to the entry named by `entry_hash`. `proof_url`, when present, must be an `http` or `https` URL.

## 3. Canonical hashing

Each object in `entries` is hashed on its own.

1. Serialize the entry as RFC 8785 JSON Canonicalization Scheme (JCS): object keys sorted recursively by UTF-16 code units, no insignificant whitespace, ECMAScript serialization of strings and numbers.
2. Encode that serialization as UTF-8.
3. Compute SHA-256 of those bytes.
4. Encode the 32-byte digest as URL-safe Base64 without `=` padding (`+` becomes `-`, `/` becomes `_`, strip `=`).

The result is exactly 43 ASCII characters from the alphabet `A–Z a–z 0–9 - _`.

`updates`, `profile`, and the surrounding `habits.json` object are not part of an entry hash.

## 4. On-chain payloads

HP1 actions are UTF-8 `OP_RETURN` payloads of at most 80 bytes.

| Payload | Meaning |
| --- | --- |
| `HP1:INIT:<url>` | Bind the spending address to a `habits.json` URL. |
| `HP1:S:<43-char-hash>` | Anchor a `start` entry. |
| `HP1:C:<43-char-hash>` | Anchor a `change` entry. |
| `HP1:E:<43-char-hash>` | Anchor an `end` entry. |

`<url>` is the remainder of the `INIT` payload and must be an absolute `http` or `https` URL. Because the whole payload is at most 80 bytes, the URL is at most 71 bytes.

A payload that is longer than 80 bytes, is not valid UTF-8, or does not match one of these forms is ignored.

### 4.1 Latest `INIT` wins

When a verifier looks up a Bitcoin address, it collects every valid `HP1:INIT:<url>` transaction spent by that address and uses the latest one. Order is:

1. Confirmed transactions before unconfirmed transactions.
2. Confirmed transactions by ascending block height.
3. Transactions in the same confirmation state, then by transaction id, for a stable result.

### 4.2 Sender check

An `OP_RETURN` counts as a valid HP1 action only when the claimed address appears in at least one input:

```text
vin[].prevout.scriptpubkey_address === btc
```

A transaction that carries an HP1 payload but does not spend from `btc` is ignored. It does not anchor an entry and it does not create a loose end.

### 4.3 Charity payment

A `change` or `end` is paid only when the same transaction that anchors it pays the previous entry's charity.

- For `HP1:C:<hash>`, the previous entry is the entry named by that change's `prev`. The transaction must pay at least that previous entry's `change_sats` to that previous entry's `charity` address.
- For `HP1:E:<hash>`, the previous entry is the entry named by that end's `prev`. The transaction must pay at least that previous entry's `end_sats` to that previous entry's `charity` address.

Payment is the sum of `vout[].value` for outputs whose `scriptpubkey_address` equals the charity address. The anchoring transaction and the payment are one atomic check: a later payment does not repair an underpaid anchor.

If the `C` or `E` hash is missing from `habits.json`, the verifier cannot read `prev` from the file. It then looks at the habits that were open immediately before that transaction:

- If exactly one habit was open, the payment rule uses that habit's current charity and sats.
- If several habits were open, the payment is accepted only when it meets at least one of those open commitments. If it meets none of them, the transaction is flagged as unpaid or underpaid.
- If no open habit can be identified, the missing-file flag still stands and the payment cannot be confirmed.

## 5. Habit status

A habit is the chain that begins at a `start` and continues through `change` and `end` entries whose `prev` links to the current tip.

| Status | Meaning |
| --- | --- |
| `Active` | The tip is an anchored `start`, the `until` date has not passed, and the habit was not ended. |
| `Changed` | The tip is an anchored `change`, the current `until` date has not passed, and the habit was not ended. |
| `Ended` | The tip is an anchored `end` whose charity payment met the previous entry's `end_sats`. |
| `Completed` | The tip is an anchored `start` or `change`, the habit was not ended, and the UTC calendar date is after `until`. No penalty payment is required. |
| `Unanchored draft` | An entry in `habits.json` has no matching on-chain anchor from `btc`. |

`until` is inclusive. A habit whose `until` is today, in UTC, is still active. It becomes `Completed` on the following UTC date.

An anchored `change` or `end` whose charity payment is short does not advance the habit to `Changed` or `Ended`. The attempt is reported as a loose end.

## 6. Loose ends

| Flag | When |
| --- | --- |
| `Loose end (missing from file)` | A valid on-chain `S`, `C`, or `E` hash is not present in `habits.json`. |
| `Loose end (unpaid or underpaid penalty)` | A valid on-chain `C` or `E` transaction did not pay at least the required sats to the previous entry's charity address. |
| `Unanchored draft` | An entry in `habits.json` has no matching valid on-chain anchor. |

A deleted rule is the missing-from-file case: the chain still shows the hash after the file no longer contains it.

## 7. Verification inputs

A verifier accepts any of:

- A `habits.json` URL.
- A Bitcoin address, resolved through the latest valid `HP1:INIT:<url>`.
- An already loaded `habits.json` object and, optionally, an already loaded transaction list.

Network defaults follow the file. Address lookup defaults to `mainnet` unless the caller selects `testnet4`. Chain data comes from an Esplora-compatible API:

- `mainnet`: `https://mempool.space/api`, with fallback `https://blockstream.info/api`
- `testnet4`: `https://mempool.space/testnet4/api`
- Any custom Esplora base URL

## 8. What HP1 does not do

HP1 does not custody funds, sign transactions, or prove that a habit was kept except through the public `updates` a person chooses to attach. The chain proves that `btc` published a hash, and that a change or end paid the charity amount committed by the previous entry.
