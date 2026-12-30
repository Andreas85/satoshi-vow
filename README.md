# Satoshi Vow Protocol & Verifier

## What this is

Satoshi Vow is a public record of habit commitments, called vows. A person publishes those vows as a JSON file. Each entry is hashed, and that hash is anchored on Bitcoin in an `OP_RETURN` output tagged `SV1`. Anyone can then check that the published record was not quietly rewritten.

Changing a habit to make it easier, or ending it, costs real sats paid to a named payee, such as a charity. That payment is the stake. Making a habit harder can be cheap or free. A draft in the JSON file is not binding until it is anchored on chain.

A vow with a deadline is completed after that UTC date unless it is ended; silence means success, and honesty is the person's responsibility.

Satoshi Vow is for people who want a commitment device with skin in the game, without a custodian or an app holding their money.

## Example

Andreas Larsson publishes a live SV1 record on mainnet:

- JSON: [https://satoshi-vow-builder.vercel.app/u/andreas](https://satoshi-vow-builder.vercel.app/u/andreas)
- Verifier: [https://satoshi-vow.vercel.app/?url=https%3A%2F%2Fsatoshi-vow-builder.vercel.app%2Fu%2Fandreas&network=mainnet](https://satoshi-vow.vercel.app/?url=https%3A%2F%2Fsatoshi-vow-builder.vercel.app%2Fu%2Fandreas&network=mainnet)

SEK figures below use 1 BTC ≈ 514,760 SEK.

### Daily walk

This habit is anchored and active. The change stake and the end stake are each 10,000 sats (about 51 SEK). Making the habit harder pays Tor Project, making it easier pays EFF, and ending it pays Tor Project. The start has no `title`, so a viewer falls back to the first sentence of the rule.

> Every day that I'm at home in my daily routine I go for a walk for at least 15 minutes, not counting my morning walk.
>
> If I change this habit to make it harder, I pay the change amount to Tor Project.
> If I change this habit to make it easier, I pay the change amount to EFF.
> If I end this habit, I pay the end amount to Tor Project.

The start is anchored with the `OP_RETURN` payload `SV1:S:GBU_o3WnHCjH8Smyp7QNLUq0Sua4Us3D_03ajZWoGkk`.

### No coffee

This habit is also anchored and active. It uses the optional `title` `No coffee`. The change stake and the end stake are each 50,000 sats (about 257 SEK). Making the habit harder, or using the adjustment clauses, pays himself. Making it easier pays EFF. Ending it pays Tor Project.

> I do not drink coffee, or any caffeinated beverages stronger than black tea.
>
> If I change this habit to make it harder, I pay the change amount to myself.
> If I change this habit to make it easier, I pay the change amount to EFF.
> If I end this habit, I pay the end amount to Tor Project.
>
> If the change or end amount is worth more than 1,000 SEK, I may adjust the amounts by paying the change amount to myself.
> If a payee's Bitcoin address is no longer valid or no longer used by its owner, I may replace it with the payee's current address by paying the change amount to myself.

## This repository

Open-source, strictly read-only verifier for Satoshi Vow protocol `SV1`.

This repository never handles private keys, signing, or wallet secrets. It reads a public JSON file and public Bitcoin chain data, then reports whether the published habit record matches the chain.

The live verifier is at [https://satoshi-vow.vercel.app](https://satoshi-vow.vercel.app).

The full protocol is in [SPEC.md](./SPEC.md). The project philosophy is in [PHILOSOPHY.md](./PHILOSOPHY.md).

A `start` or `change` entry may include an optional `title`. The title is hashed with the rest of the entry. Viewers show that title, or the first sentence of the rule when a habit has none.

## What is here

- `SPEC.md` — SV1 specification
- `packages/core` — RFC 8785 hashing, Esplora chain access, and `verifyHabits()`
- `packages/cli` — read-only command line
- Next.js app — public verifier with URL lookup and address lookup

## Setup

```bash
npm install
npm test
npm run dev
```

The web app listens on [http://localhost:3000](http://localhost:3000).

## CLI

Hash every entry in a JSON file, or hash a single entry object:

```bash
npm run cli -- hash ./commitments.json
npm run cli -- hash ./entry.json
```

Verify a public file or resolve an address through its latest `SV1:INIT:<url>`:

```bash
npm run cli -- verify --url https://example.com/commitments.json
npm run cli -- verify --address tb1q... --network testnet4
npm run cli -- verify --file ./commitments.json --network mainnet
npm run cli -- verify --url https://example.com/commitments.json --esplora https://mempool.space/testnet4/api --json
```

Exit codes: `0` clean verification, `2` loose ends found, `1` operational or schema error.

## Web verifier

The hosted app is [https://satoshi-vow.vercel.app](https://satoshi-vow.vercel.app).

- Paste a JSON file URL or a Bitcoin address. The page detects which one it is and keeps a shareable `/?url=...` or `/?address=...` query.
- An address lookup uses the latest valid `SV1:INIT:<url>` spent by that address.
- Testnet4 is selected by default. Open network options to switch to Mainnet or supply a custom Esplora base URL.
- During local development, the verifier can fetch a JSON file from `localhost` or `127.0.0.1`, such as `http://127.0.0.1:3000/u/<slug>`. Production still requires a public URL.

Remote JSON files are fetched by the server so the browser does not depend on the file host sending CORS headers.

## Library

```ts
import { hashEntry, verifyHabits, EsploraChainProvider } from "@satoshi-vow/core";

const hash = hashEntry(entry);
const result = await verifyHabits({
  url: "https://example.com/commitments.json",
  network: "testnet4",
});
```

Default Esplora endpoints:

- mainnet: `https://mempool.space/api`, fallback `https://blockstream.info/api`
- testnet4: `https://mempool.space/testnet4/api`

## License

MIT
