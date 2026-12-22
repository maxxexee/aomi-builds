# Aomi Builds

Two policy vaults, one execution harness. Aomi turns intent into a simulated transaction. Mandate and Glasswing decide whether the money is allowed to move.

Built for the Aomi Labs hackathon.

![Architecture diagram](assets/architecture.svg)

| Build | Chain | What the vault enforces | Aomi surface |
| --- | --- | --- | --- |
| [Mandate x Aomi](projects/mandate/AOMI.md) | Solana | Per-payment cap, period cap, expiry, allowlist, all on chain | Aomi `execute_svm` commits gated before signature, routed into `mandate.spend` |
| [Glasswing x Aomi](projects/glasswing-cardano/AOMI.md) | Cardano | Per-payment cap, daily cap, allowlist in a Plutus script | MCP bridge that lets an Aomi-style agent read the vault, preflight a payment, and pay the allowlisted merchant |

## The idea

An agent with a wallet is a hot key with a balance. The usual guard is code inside the agent or inside the server that sponsors its transactions. Both trust the party being limited.

Aomi does not sign. It builds and simulates transactions and hands them to a wallet. That makes Aomi a good place to put intent, and a bad place to put the only limit.

This repo puts the limit where the agent cannot edit it:

1. Aomi turns a sentence into a transaction and simulates it on a fork.
2. A gate (`projects/mandate/aomi`) or a tool surface (`projects/glasswing-cardano/aomi`) reads the proposed payment before any signature.
3. The payment is checked against a policy that lives on chain.
4. If it fits, the payment leaves the vault through the program's own `spend` path. If it does not, the commit is rejected with the same error name the chain would return.

```mermaid
flowchart LR
  U[User intent] --> A[Aomi<br/>build + simulate]
  A -->|execute_svm commit| G[Mandate gate]
  G -->|inside policy| S[mandate.spend<br/>signed by agent key]
  G -->|outside policy| R[Reject commit]
  S --> V[(Mandate vault PDA)]
  A -->|MCP tool call| B[Glasswing bridge]
  B -->|inside caps| C[(Cardano policy vault)]
  B -->|outside caps| X[Return error code]
```

## Why this is not a shallow integration

- No new trust in the agent. The caps, expiry, and allowlist live in the Solana program (`mandate`) and the Aiken validator (`glasswing_policy.ak`).
- The gate does not hold a key. It can only refuse and prepare a compliant instruction. The agent key still signs.
- Both gates mirror the on-chain checks and use the same error codes, so a block report is readable against the program source.
- Fail closed. Unknown program, missing transfer, unresolved token account, frozen vault, missing policy: all block.
- The same pattern covers two chains and two different mechanisms: an Anchor program on Solana and a Plutus script on Cardano, joined by Aomi and MCP.

## Repository layout

```
aomi-builds/
  README.md
  docs/
    01-architecture.md      trust boundaries and data flow
    02-local-testing.md     how to run everything locally
    03-other-repos.md       other repos that fit Aomi, and why
    04-hackathon.md         pitch, demo script, submission checklist
    05-aomi-primer.md       Aomi surfaces used here
  projects/
    mandate/                Solana program, Rust client, and the Aomi gate
      aomi/                 NEW: gate package (Node ESM, tests, demo, live adapter)
      AOMI.md               what it does, how it works, how to run, proof
    glasswing-cardano/      Cardano validators, off-chain service, frontend
      aomi/                 NEW: MCP bridge package (policy, client, tools, MCP server)
      AOMI.md               what it does, how it works, how to run, proof
  assets/                   diagrams and proof screenshots
```

The original repos are unchanged. `projects/mandate` and `projects/glasswing-cardano` are copies without build output, secrets, or git history.

## Quick start

Requires Node 20 or newer.

```bash
# Mandate gate: 24 tests and an offline demo
cd projects/mandate/aomi
npm install
npm test
node demo.mjs

# Glasswing bridge: 14 tests, an offline demo, and an MCP smoke check
cd ../../glasswing-cardano/aomi
npm install
npm test
node demo.mjs
npm run mcp        # stdio MCP server, waits for a client
```

Full instructions, including the original Rust and Aiken test suites, are in [docs/02-local-testing.md](docs/02-local-testing.md).

## Proof observed in this repo

Terminal output captured on 2026-12-22 while building this repo:

Mandate gate:

```text
$ npm test
tests 24
pass 24
fail 0

$ node demo.mjs
[inside policy] ALLOW  route=mandate.spend (1 instruction)
[above per-payment cap] BLOCK  CapExceeded
  reason: payment exceeds per_payment_cap
[unlisted recipient] BLOCK  NotAllowlisted
  reason: recipient is not on the mandate allowlist
```

Glasswing bridge:

```text
$ npm test
tests 14
pass 14
fail 0

$ node demo.mjs
[inside policy] ALLOW  remainingAfter=7.000000 USDM
[above per-payment cap] BLOCK  per_payment_cap
[unlisted payee] BLOCK  merchant_not_allowed

$ node mcp-smoke check
glasswing_vault_status: vault
glasswing_check_payment: vault,amountUsdm,payTo
glasswing_list_payments: vault,limit
glasswing_pay_demo: no args
```

Screenshots of the two test runs are in `assets/proof-mandate.png` and `assets/proof-glasswing.png`. The architecture diagram is `assets/architecture.svg`.

## What is proven and what is not

Proven with commands in this repo:

- Mandate gate: address extraction from Aomi `execute_svm` requests, policy mirroring, fail-closed behavior, `mandate.spend` instruction encoding, all unit tested.
- Glasswing bridge: policy mirroring, HTTP client routes, MCP tool surface and tool listing over stdio, all unit tested or smoke tested.

Not yet proven:

- A live Aomi turn routed through the Mandate gate. The adapter exists (`src/aomi-gate.mjs`) and needs a devnet mandate account, a funded agent key, and an Aomi guest session.
- A live Glasswing payment from the bridge. The hosted Cardano app was checked on 2026-12-22 and returned "Not Connected", so live reads and `pay_demo` could not run.
- The original Mandate Rust tests and the original Glasswing Aiken tests were not rerun in this session. Their commands are in the local testing guide.

## Docs

- [Architecture and trust boundaries](docs/01-architecture.md)
- [Local testing guide](docs/02-local-testing.md)
- [Other repos that fit Aomi](docs/03-other-repos.md)
- [Hackathon pitch and demo script](docs/04-hackathon.md)
- [Aomi primer for this repo](docs/05-aomi-primer.md)
- [Mandate x Aomi project page](projects/mandate/AOMI.md)
- [Glasswing x Aomi project page](projects/glasswing-cardano/AOMI.md)
