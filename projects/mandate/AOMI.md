# Mandate x Aomi

On-chain spend limits for an Aomi agent's payments on Solana.

## What it does

Mandate is a Solana program (Anchor) that binds one agent key to one mint under
a policy the owner sets once:

- `per_payment_cap`: the largest single payment
- `period_cap` and `period_seconds`: the most that can leave in one period
- `expires_at`: a hard stop
- `allowlist`: up to 8 recipients

The vault is a token account owned by the mandate PDA. `spend` is signed by the
agent and checked on chain: allowlist, expiry, cap, period, rollover. The agent
cannot edit the policy, widen the allowlist, or withdraw the vault. The owner
can.

The program is deployed on devnet at
`9izrkU3aCb3KxAcfzErm91GCSnyFEsqTkQHgKWb4hTYN`. See `README.md` for the full
program.

## The gap this build fills

Aomi can turn "pay 1.5 USDC to the merchant for the report" into a Solana
transaction. With no gate, that transaction is a plain SPL transfer from the
agent's hot wallet. The limit, if any, lives in the agent or its server.

With this gate, Aomi's proposal is screened against the mandate before any
signature, and an allowed payment is rewritten as `mandate.spend` from the
vault. The program re-checks the policy on chain, so a bug in the gate can only
make it stricter, never looser.

## How it works

```mermaid
flowchart LR
  U[User request] --> A[Aomi agent<br/>build + simulate]
  A -->|execute_svm commit| G[aomi/src/gate.mjs]
  G --> D[decode SPL transfers]
  D --> R[resolve token account<br/>owner + mint via RPC]
  R --> P[policy.mjs<br/>mirror of Mandate::charge]
  P -->|inside policy| I[encode mandate.spend<br/>agent signs]
  P -->|outside policy| X[reject commit<br/>CapExceeded / NotAllowlisted / ...]
```

| File | Purpose |
| --- | --- |
| `aomi/src/aomi-svm.mjs` | Decode Aomi `execute_svm` instructions into SPL and native transfers |
| `aomi/src/policy.mjs` | Pure mirror of `Mandate::allows` and `Mandate::charge` with the on-chain error names |
| `aomi/src/mandate.mjs` | Mandate PDA, account decoder, `spend` instruction encoder (IDL account order) |
| `aomi/src/gate.mjs` | Screening, running-period accounting across multiple transfers, route building, fail-closed rules |
| `aomi/src/aomi-gate.mjs` | Live adapter: reads the mandate from devnet, runs an Aomi turn, rejects blocked commits, prints the route |
| `aomi/demo.mjs` | Offline demo with fixture mandate and synthetic Aomi requests |
| `aomi/test/` | 30 Node tests |

### Fail closed

The gate returns a block for:

- non-`execute_svm` requests
- unknown programs or non-transfer token instructions
- requests with no value transfer
- native SOL transfers (a mandate vault holds one SPL mint)
- token accounts that cannot be resolved to an owner and mint
- transfers in the wrong mint
- any policy failure: `NotAllowlisted`, `Expired`, `ZeroAmount`, `CapExceeded`, `PeriodExhausted`

Multiple transfers in one request are counted in order against the running
period spend, so two payments that each fit alone but exceed the period cap
together are caught.

## What is innovative

- The gate is a policy mirror plus a router, not a signer. It holds no key. It
  can refuse and prepare; the wallet signs.
- Allowed payments do not use Aomi's raw transfer. They take the Mandate
  `spend` path, so enforcement happens at execution, not at proposal.
- The block report uses the program's own error codes, so a judge can map a
  block to `programs/mandate/src/state.rs` line by line.

## How to run it locally

```bash
cd projects/mandate/aomi
npm install
npm test
node demo.mjs
```

Live mode (needs a devnet mandate PDA, its vault token account, and an Aomi
session):

```bash
MANDATE_ADDRESS=<pda> MANDATE_VAULT=<token account> \
MANDATE_RPC_URL=https://api.devnet.solana.com \
AOMI_SVM_ADDRESS=<agent wallet> SOLANA_CLUSTER=devnet \
node src/aomi-gate.mjs "Pay 1.5 USDC to the merchant for the report"
```

Aomi's hosted agent only prepares Solana mainnet transfers. A devnet prompt
gets a plain text reply and no `execute_svm` commit, so the live adapter run
needs either a mainnet deployment of the program or an Aomi path that accepts
devnet.

To create a devnet mandate first (set `MANDATE_KEEP=1` to stop before
`revoke`, so the mandate and vault stay live for the adapter):

```bash
cd projects/mandate/clients/devnet
MANDATE_KEEP=1 MANDATE_RPC_URL=https://api.devnet.solana.com cargo run
```

To run the original on-chain suite (Rust 1.89, Anchor 1.2.2):

```bash
cd projects/mandate
anchor build
cargo test
```

## Proof (observed 2026-12-22)

`npm test`:

```text
> @mandate/aomi-gate@0.1.0 test
> node --test test/*.test.mjs

- allows a commit and builds the spend route
- blocks a commit and rejects it on the Aomi session
- blocks a pending action and rejects it on the Aomi run
- ignores commits and actions that are not waiting
- records a reject error without adding to rejected commits
- combines commit legs into one request
- allows an inside-policy SPL transfer and builds the spend route
- blocks a transfer above the per-payment cap
- blocks a transfer to an unlisted recipient
- blocks a transfer in the wrong mint
- blocks native SOL transfers
- blocks an unknown token account
- fails closed on an unknown program
- fails closed when no transfer is present
- fails closed on a non-SVM request
- accounts for earlier transfers in the same request
- derives a deterministic mandate PDA from owner and agent
- decodes a mandate account roundtrip
- rejects account data with the wrong discriminator
- encodes the spend instruction with the IDL account order
- rejects a zero or negative spend amount
- account discriminator is the Anchor account preimage
- allows a payment inside every limit
- rejects a recipient outside the allowlist first
- rejects a payment above per_payment_cap
- rejects a zero payment
- rejects after expiry
- counts spend across the period
- rolls the period over once it has elapsed
- parses decimal amounts without floating point
ℹ tests 30
ℹ pass 30
ℹ fail 0
```

`node demo.mjs`:

```text
Mandate x Aomi gate demo (offline)
policy: per payment 2 USDC, per day 5 USDC, allowlist [merchant, other], expires at 1700604800

[inside policy] ALLOW  route=mandate.spend (1 instruction)
[above per-payment cap] BLOCK  CapExceeded
  reason: payment exceeds per_payment_cap
[unlisted recipient] BLOCK  NotAllowlisted
  reason: recipient is not on the mandate allowlist
```

A screenshot of this run is at `assets/proof-mandate.png`.

## Live devnet run (observed 2026-12-23)

`clients/devnet` with `MANDATE_KEEP=1` on `https://api.devnet.solana.com`, owner
`5PcC2iz9XFcz28QdtBjHsgxNhqUXqrQDv1JRqSbpoSFw` and agent
`64XRsjvG5E1yzVNnhp986c275htWXWQpLRXZ3jynDheu`:

```text
mandate  GabgbvHZ2wPCLjhRtKdVfU8WnxhCedQ8fEumuGogWZNo created for the agent
vault    CDavxVFw2gmFLQGQJB8HvMXRAKoC9VWiaaHuJp9id77t funded with 4000000 units

spend 1500000 allowed: 4FoCK4ZBofUux4LVxKzYhnXakiQ6cC4Jx5LTBzPriFPNrFdzc7pGjKuM6bopcTyEDY6UhrrCZN2ZH1Bub4XGEeQY
spend 3000000 refused on chain: CapExceeded
spend 500000 to the added recipient: 25ePsJhiekuZsuENdXiaqQ9F71iVZz3K5arzqwVr98anyfKKMLVHF9AAgDHt1KRzjfyVyNrgSjx7LkGsRnNRsaHK
spend to the removed recipient refused on chain: NotAllowlisted
mandate kept live at GabgbvHZ2wPCLjhRtKdVfU8WnxhCedQ8fEumuGogWZNo
```

The signed spend is
[`4FoCK4ZBofUux4LVxKzYhnXakiQ6cC4Jx5LTBzPriFPNrFdzc7pGjKuM6bopcTyEDY6UhrrCZN2ZH1Bub4XGEeQY`](https://explorer.solana.com/tx/4FoCK4ZBofUux4LVxKzYhnXakiQ6cC4Jx5LTBzPriFPNrFdzc7pGjKuM6bopcTyEDY6UhrrCZN2ZH1Bub4XGEeQY?cluster=devnet).

## Limits and next steps

- The live Aomi turn did not stage a payment. On 2026-12-23 the adapter ran
  with a real Aomi guest session (`b20e16c7-3939-42c0-b9cd-d49a5bcaef53` on
  aomi.chat), saw no commits, and a follow-up turn on staging replied that
  Solana devnet is not available and only Solana mainnet is. So no
  `execute_svm` commit arrived for screening. The on-chain half is proven on
  devnet above; the Aomi routing needs a mainnet deployment.
- The gate prepares `mandate.spend`; it does not sign or broadcast. A wallet
  integration that signs the route is the next step.
- The SVM decoder covers System transfer and SPL Token `Transfer` and
  `TransferChecked`. Other token instructions block as unrecognized.
- Wrapping Mandate as an Aomi package (Rust/WASM tool) needs builder
  credentials. The commit-boundary gate works without them.
