# HabitProof Protocol & Verifier

Open-source, strictly read-only verifier for HabitProof protocol `HP1`.

This repository never handles private keys, signing, or wallet secrets. It reads a public `habits.json` file and public Bitcoin chain data, then reports whether the published habit record matches the chain.

The full protocol is in [SPEC.md](./SPEC.md).

## What is here

- `SPEC.md` — HP1 specification
- `packages/core` — RFC 8785 hashing, Esplora chain access, and `verifyHabits()`
- `packages/cli` — read-only command line
- Next.js app — public verifier with URL lookup, address lookup, and an interactive demo

## Setup

```bash
npm install
npm test
npm run dev
```

The web app listens on [http://localhost:3000](http://localhost:3000).

## CLI

Hash every entry in a `habits.json` file, or hash a single entry object:

```bash
npm run cli -- hash ./habits.json
npm run cli -- hash ./entry.json
```

Verify a public file or resolve an address through its latest `HP1:INIT:<url>`:

```bash
npm run cli -- verify --url https://example.com/habits.json
npm run cli -- verify --address tb1q... --network testnet4
npm run cli -- verify --file ./habits.json --network mainnet
npm run cli -- verify --url https://example.com/habits.json --esplora https://mempool.space/testnet4/api --json
```

Exit codes: `0` clean verification, `2` loose ends found, `1` operational or schema error.

## Web verifier

- Look up a `habits.json` URL. The page keeps a shareable `/?url=...` query.
- Look up a Bitcoin address. The verifier uses the latest valid `HP1:INIT:<url>` spent by that address.
- Toggle Mainnet / Testnet4, or supply a custom Esplora base URL.
- Open the interactive demo to see sample Active, Changed, Completed, draft, and loose-end states.

Remote `habits.json` files are fetched by the server so the browser does not depend on the file host sending CORS headers.

## Library

```ts
import { hashEntry, verifyHabits, EsploraChainProvider } from "@habitproof/core";

const hash = hashEntry(entry);
const result = await verifyHabits({
  url: "https://example.com/habits.json",
  network: "testnet4",
});
```

Default Esplora endpoints:

- mainnet: `https://mempool.space/api`, fallback `https://blockstream.info/api`
- testnet4: `https://mempool.space/testnet4/api`

## License

MIT
