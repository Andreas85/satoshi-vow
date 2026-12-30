# Satoshi Vow Protocol & Verifier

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
