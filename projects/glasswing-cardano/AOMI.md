# Glasswing x Aomi

A policy-capped Cardano spending vault, exposed to Aomi-style agents as an MCP tool surface.

## What it does

Glasswing on Cardano gives an owner a vault with rules in a Plutus script:
per-payment cap, daily cap over a time window, and an allowlist of payees. An
agent holds a key that can only spend inside those rules. Every spend must pass
the cap checks and the exact datum transition or the transaction cannot be
built. The off-chain service builds spends, signs with the agent key, submits
to preprod, and serves a dashboard and x402 purchase flow.

See `README.md` and `HANDOFF.md` for the full project, validators, and deployed
addresses.

## Honest boundary: Aomi does not support Cardano

Aomi's chains are EVM and Solana, and its x402 stack is EVM. Aomi cannot build a
Cardano transaction.

So this build does not pretend to be an Aomi executor on Cardano. It exposes the
vault over MCP, the same protocol Aomi uses for its own hosted tool server
(`https://mcp.aomi.dev/`). An Aomi-style agent can call these tools in the same
turn where it does EVM or Solana work: read the vault, preflight a payment, pay
the allowlisted merchant. The Plutus script remains the authority.

## How it works

```mermaid
flowchart LR
  A[Aomi-style agent<br/>MCP client] -->|tools/call| M[glasswing MCP bridge<br/>aomi/src/mcp-server.mjs]
  M --> V[vault_status]
  M --> C[check_payment]
  M --> L[list_payments]
  M --> P[pay_demo]
  V --> API[Glasswing control API]
  C --> POL[policy.mjs<br/>mirror of handleSpend]
  L --> API
  P --> API
  API --> S[(Cardano policy vault)]
```

### Tools

| Tool | Input | Returns |
| --- | --- | --- |
| `glasswing_vault_status` | `vault` | status, balance, policy, spend window, capabilities |
| `glasswing_check_payment` | `vault`, `amountUsdm`, `payTo` | allowed, or the API error code (`per_payment_cap`, `merchant_not_allowed`, `daily_cap`, `insufficient_balance`, `vault_frozen`) |
| `glasswing_list_payments` | `vault`, `limit` | recent settled payments |
| `glasswing_pay_demo` | none | calls `POST /api/demo/pay` on the configured deployment |

### Files

| File | Purpose |
| --- | --- |
| `aomi/src/policy.mjs` | Pure mirror of the `handleSpend` preflight: active vault, allowlist, per-payment cap, remaining window, balance |
| `aomi/src/glasswing-client.mjs` | HTTP client for `/api/vaults/:address`, `/payments`, `/spend`, `/api/demo/pay` |
| `aomi/src/tools.mjs` | Tool definitions shared by tests and the MCP server |
| `aomi/src/mcp-server.mjs` | Stdio MCP server registering the four tools |
| `aomi/demo.mjs` | Offline demo, plus `--live` read-only mode |
| `aomi/test/` | 14 Node tests |

## What is innovative

- The MCP seam lets a harness on EVM or Solana use a policy vault on a third
  chain without asking Aomi to add that chain and without a bridge.
- The policy mirror uses the API's own error codes, so an agent gets a block
  reason it can explain before any transaction exists.
- The vault's hard caps hold even if the agent ignores the preflight: the
  script and server reject the spend independently.

## How to run it locally

```bash
cd projects/glasswing-cardano/aomi
npm install
npm test
node demo.mjs
npm run mcp        # stdio MCP server; set GLASSWING_API_URL
```

Environment:

| Variable | Default | Meaning |
| --- | --- | --- |
| `GLASSWING_API_URL` | `http://127.0.0.1:8080` | Glasswing control API origin |

Live read-only check:

```bash
GLASSWING_API_URL=http://127.0.0.1:8080 node demo.mjs --live
```

Start the local control server from `projects/glasswing-cardano` (see its
README for `just` targets and `off-chain`). The hosted Cardano instance from the
handoff (`https://glasswing-live.brimble.app`) returned a "Not Connected" page
when checked on 2026-12-22. `https://glasswing.run` now serves the Stellar
version of Glasswing.

## Proof (observed 2026-12-22)

`npm test`:

```text
> @glasswing/aomi-bridge@0.1.0 test
> node --test test/*.test.mjs

- allows a payment inside the vault caps
- kills a payee that is not allowlisted
- blocks a payment above the per-payment cap
- blocks a payment above the remaining daily cap
- blocks a payment above the vault balance
- blocks a frozen vault
- blocks a vault with no policy
- parses USDM strings into micro units
- glasswing_vault_status returns the cap summary
- glasswing_check_payment returns a block decision with the API error code
- glasswing_pay_demo calls the demo endpoint
- glasswing_list_payments passes the limit through
- client maps API errors into Error with code and status
- client posts JSON to the demo pay route
ℹ tests 14
ℹ pass 14
ℹ fail 0
```

`node demo.mjs`:

```text
Glasswing x Aomi bridge demo (offline)
vault policy: per payment 2.000000 USDM, remaining today 8.500000 USDM, balance 14.000000 USDM

[inside policy] ALLOW  remainingAfter=7.000000 USDM
[above per-payment cap] BLOCK  per_payment_cap
[unlisted payee] BLOCK  merchant_not_allowed
```

MCP server smoke test (SDK client over stdio, tools listed):

```text
glasswing_vault_status: vault
glasswing_check_payment: vault,amountUsdm,payTo
glasswing_list_payments: vault,limit
glasswing_pay_demo: no args
```

Screenshots of the test run and MCP listing are at `assets/proof-glasswing.png`.

## Limits and next steps

- Live reads and `pay_demo` were not run because the hosted Cardano app was
  offline. The client and tools are unit tested against fake fetch responses.
- `glasswing_pay_demo` uses the deployment's demo agent key on the server. A
  production spend path needs the agent key holder to sign the cbor returned by
  `POST /api/vaults/:address/spend`; that signing step is not in the bridge yet.
- The bridge is not published as an Aomi package. That needs builder
  credentials. Until then it runs as a stdio MCP server beside the agent, the
  same pattern the R3nzo Aomi guard uses.
