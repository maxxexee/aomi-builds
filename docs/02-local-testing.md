# Local testing guide

Everything below runs from the repo root: `/Users/mac/aomi-builds`.

## Prerequisites

- Node 20 or newer and npm.
- Optional, only for the original project suites:
  - Rust 1.89.0, Solana platform tools, and Anchor 1.2.2 (Mandate on-chain tests).
  - Aiken and `just` (Glasswing on-chain tests).

## 1. Mandate gate (Aomi integration)

```bash
cd projects/mandate/aomi
npm install
npm test
node demo.mjs
```

Expected test result (observed 2026-12-23): 30 tests, 30 pass, 0 fail. The
tests cover:

- policy mirror: allowlist, expiry, zero amount, per-payment cap, period cap, period rollover (7)
- mandate encoding: PDA, account decode roundtrip, discriminator, `spend` instruction data and account order (6)
- gate: allow with route, cap block, allowlist block, wrong mint, native SOL, unresolved token account, unknown program, no transfer, non-SVM request, running period accounting (10)
- live adapter: allowed commit route, blocked commit reject, action reject, ignored states, reject error, combined legs (6)
- decimal parsing (1)

Expected demo output:

```text
Mandate x Aomi gate demo (offline)
policy: per payment 2 USDC, per day 5 USDC, allowlist [merchant, other], expires at 1700604800

[inside policy] ALLOW  route=mandate.spend (1 instruction)
[above per-payment cap] BLOCK  CapExceeded
  reason: payment exceeds per_payment_cap
[unlisted recipient] BLOCK  NotAllowlisted
  reason: recipient is not on the mandate allowlist
```

### Live mode (needs a devnet mandate and an Aomi guest session)

The live adapter reads a Mandate account from devnet, runs an Aomi turn, screens
each `execute_svm` commit, rejects blocked commits, and prints the `mandate.spend`
route for allowed ones. The gate holds no key.

```bash
cd projects/mandate/aomi
MANDATE_ADDRESS=<mandate PDA> \
MANDATE_VAULT=<vault token account> \
MANDATE_RPC_URL=https://api.devnet.solana.com \
AOMI_SVM_ADDRESS=<agent wallet> \
SOLANA_CLUSTER=devnet \
node src/aomi-gate.mjs "Pay 1.5 USDC to the merchant for the report"
```

Environment variables:

| Variable | Meaning |
| --- | --- |
| `MANDATE_ADDRESS` | Mandate PDA. Derive with `deriveMandatePda({owner, agent})`. |
| `MANDATE_VAULT` | The mandate's associated token account for its mint. |
| `MANDATE_RPC_URL` | Solana RPC. Defaults to devnet. |
| `AOMI_BASE_URL` | Aomi API origin. Defaults to `https://aomi.chat`. |
| `AOMI_AGENT` | Optional `publisher/name` target. |
| `AOMI_SVM_ADDRESS` | Wallet address shown to Aomi as the connected SVM wallet. |
| `SOLANA_CLUSTER` | Cluster label passed to Aomi. Defaults to `devnet`. |

To create a devnet mandate first, use the original client:

```bash
cd projects/mandate/clients/devnet
MANDATE_KEEP=1 MANDATE_RPC_URL=https://api.devnet.solana.com cargo run
```

That prints the mandate address, the vault, and every instruction result.
`MANDATE_KEEP=1` stops before `revoke` so the mandate stays live for the Aomi
adapter. The keys live under `clients/devnet/target/devnet/` (gitignored).
Observed on 2026-12-23: a signed 1.5-token `spend` landed in tx
`4FoCK4ZBofUux4LVxKzYhnXakiQ6cC4Jx5LTBzPriFPNrFdzc7pGjKuM6bopcTyEDY6UhrrCZN2ZH1Bub4XGEeQY`
on devnet; 3.0 was refused with `CapExceeded`; a removed recipient was refused
with `NotAllowlisted`. Aomi's hosted agent only prepares Solana mainnet
transfers, so a devnet live-adapter prompt returns text and no commit.

### Original Mandate on-chain suite

```bash
cd projects/mandate
anchor build
cargo test
```

The README in `projects/mandate/README.md` says this runs 46 tests against the
compiled `.so` in LiteSVM. This was not rerun in this session because the build
output (`target/`) was not copied and the Rust toolchain build takes several
minutes.

## 2. Glasswing bridge (Aomi integration)

```bash
cd projects/glasswing-cardano/aomi
npm install
npm test
node demo.mjs
```

Expected test result (observed 2026-12-22): 14 tests, 14 pass, 0 fail. The
tests cover:

- policy mirror: inside caps, allowlist, per-payment cap, remaining daily cap, balance, frozen vault, missing policy, USDM parsing (8)
- tools and client: vault status, check payment, pay demo, list payments, API error mapping, POST body (6)

### MCP server smoke test

The server speaks MCP over stdio and registers four tools:

```text
glasswing_vault_status: vault
glasswing_check_payment: vault,amountUsdm,payTo
glasswing_list_payments: vault,limit
glasswing_pay_demo: no args
```

Start it with:

```bash
cd projects/glasswing-cardano/aomi
GLASSWING_API_URL=http://127.0.0.1:8080 npm run mcp
```

Point any MCP client at `node src/mcp-server.mjs` with that env var. Example
Claude Desktop entry:

```json
{
  "mcpServers": {
    "glasswing": {
      "command": "node",
      "args": ["/Users/mac/aomi-builds/projects/glasswing-cardano/aomi/src/mcp-server.mjs"],
      "env": { "GLASSWING_API_URL": "http://127.0.0.1:8080" }
    }
  }
}
```

### Live read demo

```bash
cd projects/glasswing-cardano/aomi
GLASSWING_API_URL=http://127.0.0.1:8080 node demo.mjs --live
```

A failed read prints `SKIPPED` with the reason. A skip is never a pass.

As of 2026-12-22, the known hosted Cardano URL from the Glasswing handoff
(`https://glasswing-live.brimble.app`) returned a "Not Connected" page, and
`https://glasswing.run` now serves the Stellar version of Glasswing. Run the
local control server from `projects/glasswing-cardano` (its own README has the
`just` targets and the `off-chain` control server) and point `GLASSWING_API_URL`
at it.

### Original Glasswing suites

From `projects/glasswing-cardano/README.md`:

```bash
just build          # 7 validators, no Aiken warnings
just test-on-chain  # 32 inline checks
cd off-chain && npm ci && npm test   # 5 derivation tests
```

`just test` starts a Yaci DevKit devnet and runs the full create, spend,
refusal, close, x402 purchase, and revoke flow. These need Aiken, the Cardano
toolchain, and the devnet services. They were not rerun in this session.

## 3. R3nzo guard (Aomi integration)

```bash
cd projects/r3nzo
npm test
cd mcp-server && npm install && npm run build
cd ../aomi-guard && npm install
npm run mcp:check
npm run test:blocked
```

Expected results (observed 2026-12-22):

- Root `npm test`: 13 tests, 13 pass, 0 fail. Covers sanctions loading and
  matching, API key auth, and rate limiting.
- `npm run mcp:check`: lists 5 tools and returns `BLOCK` risk 85 for
  `0x0330070FD38Ec3bB94F58FA55D40368271E9e54A` and `APPROVE` risk 0 for
  `0x0000000000000000000000000000000000000001`.
- `npm run test:blocked`: `PASS`, `blockedAt=preflight`, `aomiSessionId=null`.

### Live Aomi demo and commit proof

```bash
cd projects/r3nzo/aomi-guard
npm run demo          # 3 steps, needs an Aomi guest session for step 3
npm run prove:commit  # rejects a real Aomi commit at review
```

Aomi's guest sign-in is rate-limited per IP. The guard caches the bearer in
`.aomi-guest.json` (gitignored) and reuses it. A skip is never a pass. Override
`AOMI_BASE_URL`, `AOMI_SENDER`, `AOMI_CHAIN_ID`, or `AOMI_AGENT` if needed.
The full guard options are in `projects/r3nzo/aomi-guard/README.md`.

## 4. Aomi Build package

The Mandate build is also an Aomi Build package with SDK 8 (`aomi-build/`).

```bash
npm install -g @aomi-labs/cli@latest
aomi --version
cd aomi-build
aomi build doctor   # ok
aomi build test     # mandate 0 passed, 0 failed
```

The package is text-only: a skill, the Mandate IDL, and a `calls` entry that
allows only `spend` with `agent: $wallet`. It has no Rust Wasm tools and no
fixtures, so `aomi build test` checks the bundle only.

To publish (needs a builder key from `https://staging.aomi.build` under Keys):

```bash
export AOMI_BUILDER_KEY="aomi_key_..."
export AOMI_BUILD_URL=https://staging.aomi.build
cd aomi-build
aomi build whoami
aomi build publish --promote
```

Never commit the key. The repo `.env` is gitignored. Observed on 2026-12-22:

```text
published maxxexee/mandate 0.1.0 (release 1) · live 1
built with build-core 8.0.0 · text-only · needs engine ^2.0
listing: unlisted
```

To turn it on in Chat, create an activation code with
`aomi build codes create mandate` and activate it in the Library. A new package
stays unlisted until Aomi verifies it.

## 5. Full repo check

From the repo root:

```bash
(cd projects/mandate/aomi && npm test && node demo.mjs > /dev/null)
(cd projects/glasswing-cardano/aomi && npm test && node demo.mjs > /dev/null)
(cd projects/r3nzo && npm test)
(cd aomi-build && aomi build doctor && aomi build test)
```

## 6. Live demo site and staging agent

The live page is https://maxxexee.github.io/aomi-demo/ (public demo repo:
https://github.com/maxxexee/aomi-demo). Source is in `demo-site/`.

```bash
cd demo-site
npm install
npm run build
npm run preview  # http://localhost:4173/aomi-demo/
DEMO_URL=http://localhost:4173/aomi-demo/ npm run smoke
```

The page checks payments with `projects/mandate/aomi/src/policy.mjs` against a
demo mandate fixture, and embeds the staging agent `maxxexee/mandate-guard`
(release 3, live). To republish the agent after editing its voice:

```bash
cd aomi-build
aomi build doctor
aomi build publish --promote
```

`npm run smoke` sends one live Aomi guest prompt. Guest sessions are rate
limited per IP, so the chat may return a retry message. The policy check has no
network dependency. To record the demo video (needs `ffmpeg` and Chrome):

```bash
cd demo-site
npm run record   # writes assets/demo-mandate.mp4
```

## Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| `amount must be a bigint` | Passed a number to `evaluateSpend` | Use `parseUnits("1.5", 6)` or a bigint |
| `UnresolvedTokenAccount` | The token account address is not a parsed SPL account on that RPC | Pass the right cluster and a real token account |
| `UnsupportedRequest` | The Aomi request is not `execute_svm` | Mandate route only handles Solana payment requests |
| `SKIPPED` in live Glasswing demo | API not reachable or hosted app offline | Start the local control server and set `GLASSWING_API_URL` |
| Aomi live run returns HTTP 429 | Anonymous guest sign-in is rate-limited per IP | Wait, use a cached guest token, or use wallet sign-in or a project key |
| `tsc: command not found` in R3nzo | `mcp-server` dependencies were not installed | Run `npm install` in `projects/r3nzo/mcp-server` before `npm run build` |
| `AOMI_BUILDER_KEY` missing when publishing | Key not exported in the shell | Export it or load the gitignored `.env`; never commit it |
| `aomi build publish` reports `version_exists` | The version is already published | Bump `package.version` in `aomi-build/packages/mandate/aomi.yaml` |
