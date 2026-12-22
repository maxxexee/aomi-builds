# Architecture and trust boundaries

## The thesis

Aomi is the best place to turn intent into a simulated transaction. It is not the place to store the only spending limit, because an agent that can call Aomi can ask for any transaction it likes.

So the limit goes on chain, in a vault the agent does not own, and a gate sits between Aomi's proposal and any signature.

```
intent -> Aomi (build + simulate on a fork) -> gate / tool -> on-chain policy -> vault spend
                                       |
                                       +-> reject with the chain's own error code
```

## Trust boundaries

| Party | Holds | Can do | Cannot do |
| --- | --- | --- | --- |
| Aomi | No key for the user | Build, simulate, propose a commit | Sign or move funds |
| Gate (`mandate/aomi`) | No key | Read the policy, reject, prepare a `mandate.spend` instruction | Sign, widen the policy, change the allowlist |
| Agent key | Solana key | Sign `mandate.spend` within the policy | Exceed caps, pay an unlisted recipient, spend after expiry, edit the policy |
| Mandate program | Vault PDA | Enforce caps, period, expiry, allowlist on every `spend` | Be edited by the agent |
| Glasswing bridge (`glasswing-cardano/aomi`) | API token for the configured deployment; no user key | Read the vault, preflight, call the configured pay route | Edit the Plutus policy, spend outside the caps |
| Glasswing vault script | Vault UTxO | Enforce per-payment cap, window cap, exact datum transition | Be bypassed by the agent |
| R3nzo guard (`r3nzo/aomi-guard`) | R3nzo MCP client; no key | Refuse a request at preflight, reject a commit at review | Sign, broadcast, edit the sanctions list |
| R3nzo MCP server | Local OFAC data; optional T3N key | Return APPROVE, REVIEW, or BLOCK for a wallet | Move funds, bypass the guard |

## Mandate flow (Solana)

```mermaid
sequenceDiagram
  participant U as User
  participant A as Aomi agent
  participant G as Mandate gate
  participant R as RPC
  participant P as Mandate program
  participant W as Agent wallet

  U->>A: "Pay 1.5 USDC to the merchant for the report"
  A->>A: build and simulate execute_svm request
  A-->>G: commit (needs_signature)
  G->>G: decode SPL transfers from instructions
  G->>R: resolve destination token account to owner and mint
  G->>G: mirror charge(): allowlist, expiry, cap, period, rollover
  alt inside policy
    G-->>A: leave commit pending, emit mandate.spend route
    W->>P: sign and send spend(amount)
    P->>P: re-check policy on chain, move tokens from vault
  else outside policy
    G->>A: reject commit with code (CapExceeded, NotAllowlisted, ...)
  end
```

Key detail: an allowed payment is not Aomi's raw transfer from the agent's own
wallet. The gate rewrites the payment as `mandate.spend` from the vault, so the
chain enforces the policy at execution time. The gate never signs; the agent
wallet signs the instruction the gate prepared.

## Glasswing flow (Cardano)

```mermaid
sequenceDiagram
  participant U as User
  participant A as Aomi agent (or any MCP client)
  participant B as Glasswing MCP bridge
  participant API as Glasswing control API
  participant S as Cardano policy script

  U->>A: "Buy the report from the allowlisted merchant"
  A->>B: glasswing_vault_status(vault)
  B->>API: GET /api/vaults/:address
  A->>B: glasswing_check_payment(vault, 1.5, payTo)
  B->>B: mirror handleSpend checks (active, allowlist, caps, balance)
  alt inside caps
    A->>B: glasswing_pay_demo()
    B->>API: POST /api/demo/pay
    API->>S: build spend tx signed by the configured agent key
    S-->>API: accept only if caps and datum transition hold
  else outside caps
    B-->>A: error code per_payment_cap or merchant_not_allowed
  end
```

### Honest boundary note

Aomi does not support Cardano. Its chains are EVM and Solana, and its x402
stack is EVM. The Glasswing build therefore uses MCP as the seam: the vault is
exposed as MCP tools that an Aomi-compatible agent can call while Aomi still
handles EVM or Solana work in the same turn. The policy is enforced by the
Cardano script, not by Aomi.

### R3nzo flow (Ethereum / Base)

```mermaid
sequenceDiagram
  participant U as User
  participant G as R3nzo guard
  participant M as R3nzo MCP server
  participant A as Aomi agent

  U->>G: "Send 1 wei of ETH on Base to 0x..."
  G->>M: check_wallet for every 0x address in the request
  alt not APPROVE
    M-->>G: BLOCK
    G-->>U: exit 2, no Aomi session, nothing staged
  else APPROVE
    G->>A: run the agent
    A-->>G: Commit (needs_signature)
    G->>G: decode recipients (native, ERC-20 transfer / transferFrom)
    G->>M: check_wallet again
    alt not APPROVE
      G->>A: reject the Commit, blockedAt: "commit"
    else APPROVE
      G-->>U: leave the Commit pending signature
    end
  end
```

An MCP error counts as a refusal. A commit whose recipient cannot be decoded
is rejected. The guard holds no key, so it can only refuse.

## Fail-closed rules

R3nzo guard:

- Any verdict other than `APPROVE` at preflight: exit 2, no Aomi session.
- Any verdict other than `APPROVE` at commit review: reject the commit.
- MCP error: recorded as `ERROR` and treated as a block.
- Undecodable commit recipient: rejected.

Mandate gate:

- Request is not `execute_svm`: block `UnsupportedRequest`.
- Unknown program or non-transfer instruction: block `UnrecognizedInstruction`.
- No value transfer: block `NoPaymentsFound`.
- Native SOL transfer: block `UnsupportedAsset` (mandate vaults hold SPL).
- Token account cannot be resolved: block `UnresolvedTokenAccount`.
- Wrong mint: block `WrongMint`.
- Policy failure: block with the on-chain code (`CapExceeded`, `PeriodExhausted`, `NotAllowlisted`, `Expired`, `ZeroAmount`).
- Multiple transfers in one request are counted in order against the running period spend.

Glasswing bridge:

- Vault not active: `vault_frozen`.
- No policy: `vault_unavailable`.
- Payee not allowlisted: `merchant_not_allowed`.
- Above per-payment cap: `per_payment_cap`.
- Above remaining window: `daily_cap`.
- Above balance: `insufficient_balance`.

## Files that implement the boundary

| Path | Role |
| --- | --- |
| `projects/mandate/aomi/src/aomi-svm.mjs` | Decode Aomi `execute_svm` instructions into transfers |
| `projects/mandate/aomi/src/policy.mjs` | Pure mirror of `Mandate::charge` |
| `projects/mandate/aomi/src/mandate.mjs` | PDA, account decode, `spend` instruction encoding |
| `projects/mandate/aomi/src/gate.mjs` | Screening, running-period accounting, route building |
| `projects/mandate/aomi/src/aomi-gate.mjs` | Live Aomi adapter (commit and action handlers) |
| `projects/glasswing-cardano/aomi/src/policy.mjs` | Pure mirror of `handleSpend` checks |
| `projects/glasswing-cardano/aomi/src/glasswing-client.mjs` | Control API client |
| `projects/glasswing-cardano/aomi/src/tools.mjs` | Tool definitions shared by tests and MCP server |
| `projects/glasswing-cardano/aomi/src/mcp-server.mjs` | Stdio MCP server |
| `projects/r3nzo/aomi-guard/src/guard.mjs` | Preflight and commit/action gate around `aomi.agent.run` |
| `projects/r3nzo/aomi-guard/src/r3nzo-mcp.mjs` | Stdio MCP client for the R3nzo MCP server |
| `projects/r3nzo/mcp-server/src/index.ts` | R3nzo MCP server with 5 compliance tools |
