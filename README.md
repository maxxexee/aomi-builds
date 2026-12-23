# Aomi Builds

Policy gates for Aomi agents. Aomi turns intent into a simulated transaction. Mandate and Glasswing decide whether the money is allowed to move. R3nzo decides whether the recipient is sanctioned.

Built for the Aomi Labs hackathon. Live demo: https://maxxexee.github.io/aomi-demo/
([demo source](https://github.com/maxxexee/aomi-demo)).

![Architecture diagram](assets/architecture.svg)

| Build | Chain | What the vault enforces | Aomi surface |
| --- | --- | --- | --- |
| [Mandate x Aomi](projects/mandate/AOMI.md) | Solana | Per-payment cap, period cap, expiry, allowlist, all on chain | Aomi `execute_svm` commits gated before signature, routed into `mandate.spend` |
| [Glasswing x Aomi](projects/glasswing-cardano/AOMI.md) | Cardano | Per-payment cap, daily cap, allowlist in a Plutus script | MCP bridge that lets an Aomi-style agent read the vault, preflight a payment, and pay the allowlisted merchant |
| [R3nzo x Aomi](projects/r3nzo/AOMI.md) | Ethereum / Base | 120 OFAC sanctioned addresses screened before and after the agent proposes a transaction | Stdio MCP server plus guard around Aomi commits |

## The idea

An agent with a wallet is a hot key with a balance. The usual guard is code inside the agent or inside the server that sponsors its transactions. Both trust the party being limited.

Aomi does not sign. It builds and simulates transactions and hands them to a wallet. That makes Aomi a good place to put intent, and a bad place to put the only limit.

This repo puts the limit where the agent cannot edit it:

1. Aomi turns a sentence into a transaction and simulates it on a fork.
2. A gate (`projects/mandate/aomi`, `projects/r3nzo/aomi-guard`) or a tool surface (`projects/glasswing-cardano/aomi`) reads the proposed payment before any signature.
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
- The Mandate and Glasswing gates mirror the on-chain checks and use the same error codes, so a block report is readable against the program source.
- Fail closed. Unknown program, missing transfer, unresolved token account, frozen vault, missing policy: all block.
- The same pattern covers two chains and two mechanisms: an Anchor program on Solana and a Plutus script on Cardano, joined by Aomi and MCP. R3nzo adds a third gate on EVM flows: an AML preflight and commit review around the agent.

## Aomi Build package

The Mandate build is published as an Aomi Build package with SDK 8:
`maxxexee/mandate` 0.1.0 (release 1, live, unlisted, text-only). It declares
the Mandate program IDL on Solana, allows staging only the `spend` instruction,
and adds a skill that checks the policy before staging. The Node gate in
`projects/mandate/aomi` remains the commit screener in this repo.

The skill is packaged in a public staging agent, `maxxexee/mandate-guard`
(release 3, live), and embedded in the live demo page. The agent answers demo
policy questions directly, for example "Pay 1.5 USDC to the merchant. Is it
allowed?" returns ALLOW under the demo policy. Allowed origins are
`https://maxxexee.github.io`, `http://localhost:5173`, and
`http://localhost:4173`.

```bash
cd aomi-build
aomi build doctor   # ok
aomi build test     # mandate 0 passed, 0 failed
```

Publishing needs `AOMI_BUILDER_KEY` and `AOMI_BUILD_URL=https://staging.aomi.build`
in a local `.env` (gitignored) or the shell. See
[docs/02-local-testing.md](docs/02-local-testing.md).

## Repository layout

```
aomi-builds/
  README.md
  docs/
    01-architecture.md      trust boundaries and data flow
    02-local-testing.md     how to run everything locally
    05-aomi-primer.md       Aomi surfaces used here
  aomi-build/               Aomi Build project (SDK 8): maxxexee/mandate package
                            and maxxexee/mandate-guard agent
  demo-site/                Vite page deployed to GitHub Pages (live link above)
  projects/
    mandate/                Solana program, Rust client, and the Aomi gate
      aomi/                 NEW: gate package (Node ESM, tests, demo, live adapter)
      AOMI.md               what it does, how it works, how to run, proof
    glasswing-cardano/      Cardano validators, off-chain service, frontend
      aomi/                 NEW: MCP bridge package (policy, client, tools, MCP server)
      AOMI.md               what it does, how it works, how to run, proof
    r3nzo/                  R3nzo AML compliance API, MCP server, and Aomi guard
      aomi-guard/           guard that blocks sanctioned transfers before and after Aomi
      AOMI.md               what it does, how it works, how to run, proof
  assets/                   diagrams, proof screenshots, and demo video
```

The original repos are unchanged. `projects/mandate`, `projects/glasswing-cardano`, and `projects/r3nzo` are copies without build output, secrets, or git history.

## Quick start

Requires Node 20 or newer.

```bash
# Mandate gate: 30 tests and an offline demo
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

# R3nzo guard: 13 unit tests, MCP check, and the blocked-transfer test
cd ../../r3nzo
npm test
cd mcp-server && npm install && npm run build
cd ../aomi-guard && npm install
npm run mcp:check
npm run test:blocked
```

Full instructions, including the original Rust and Aiken test suites, are in [docs/02-local-testing.md](docs/02-local-testing.md).

## Proof observed in this repo

Terminal output captured on 2026-12-22 while building this repo:

Mandate gate:

```text
$ npm test
tests 30
pass 30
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

R3nzo guard:

```text
$ npm test
tests 13
pass 13
fail 0

$ npm run test:blocked
PASS: 0x0330070fd38ec3bb94f58fa55d40368271e9e54a -> BLOCK risk=85
  flag=directly_sanctioned (OFAC Sanctioned Address)
  blockedAt=preflight aomiSessionId=null
```

Screenshots of the Mandate and Glasswing test runs are in `assets/proof-mandate.png` and `assets/proof-glasswing.png`. The architecture diagram is `assets/architecture.svg`. R3nzo's dashboard screenshots are in `projects/r3nzo/docs/assets/`.

Aomi Build:

```text
$ aomi build doctor
ok

$ aomi build test
mandate  0 passed, 0 failed
0.1.0 · built with build-core 8.0.0 · text-only · needs engine ^2.0

$ aomi build publish --promote
published maxxexee/mandate 0.1.0 (release 1) · live 1
built with build-core 8.0.0 · text-only · needs engine ^2.0
listing: unlisted
```

## What is proven and what is not

Proven with commands in this repo:

- Mandate gate: address extraction from Aomi `execute_svm` requests, policy mirroring, fail-closed behavior, `mandate.spend` instruction encoding, all unit tested.
- Mandate devnet: `clients/devnet` ran on 2026-12-23 against the deployed program (`9izrk...hTYN`). A signed `mandate.spend` of 1.5 tokens landed in tx `4FoCK4ZBofUux4LVxKzYhnXakiQ6cC4Jx5LTBzPriFPNrFdzc7pGjKuM6bopcTyEDY6UhrrCZN2ZH1Bub4XGEeQY` on devnet, a 3.0 payment was refused on chain with `CapExceeded`, and a removed recipient was refused with `NotAllowlisted`.
- R3nzo guard: sanctions matching and API security unit tested; MCP server and guard block a sanctioned transfer at preflight in this copy.
- Aomi Build: `maxxexee/mandate` 0.1.0 passed `aomi build doctor`, `aomi build test`, and `aomi build publish --promote` to staging on 2026-12-22.
- Aomi agent: `maxxexee/mandate-guard` release 3 is live on staging. The live demo page answered the payment prompt with an ALLOW verdict under the demo policy in a browser check.
- Live demo page: all four policy presets and the live agent chat passed `scripts/smoke-demo.mjs` against https://maxxexee.github.io/aomi-demo/.
- Glasswing bridge: policy mirroring, HTTP client routes, MCP tool surface and tool listing over stdio, all unit tested or smoke tested.

Not yet proven:

- A live Aomi turn that stages a payment for the Mandate gate. The adapter ran against a real Aomi guest session on 2026-12-23, but Aomi's hosted agent refused to prepare a Solana devnet transfer: it supports Solana mainnet only. The full path needs a mainnet program deployment and a funded mainnet wallet.
- A live Glasswing payment from the bridge. The hosted Cardano app was checked on 2026-12-22 and returned "Not Connected", so live reads and `pay_demo` could not run.
- The original Mandate Rust tests and the original Glasswing Aiken tests were not rerun in this session. Their commands are in the local testing guide.
- R3nzo `demo` and `prove:commit` were not rerun in this copy because they need a live Aomi guest session, which is rate-limited per IP.
- The Aomi Build package is text-only: a skill plus the Mandate IDL and `spend` call. It has no Wasm tools and no fixtures, and it is unlisted until Aomi verifies it. Glasswing (Cardano) and R3nzo (Node MCP) are not packaged for Aomi Build.
- The live demo policy check uses a demo mandate fixture in the browser. The live agent uses the demo policy unless given a live vault account. Neither signs or sends a payment.

## Docs

- [Architecture and trust boundaries](docs/01-architecture.md)
- [Local testing guide](docs/02-local-testing.md)
- [Aomi primer for this repo](docs/05-aomi-primer.md)
- [Mandate x Aomi project page](projects/mandate/AOMI.md)
- [Glasswing x Aomi project page](projects/glasswing-cardano/AOMI.md)
- [R3nzo x Aomi project page](projects/r3nzo/AOMI.md)
