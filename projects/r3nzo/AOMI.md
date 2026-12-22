# R3nzo x Aomi

R3nzo screens Ethereum wallets against 120 OFAC addresses and returns
`APPROVE`, `REVIEW`, or `BLOCK` with a risk score, flags, and an audit ID. Its
`aomi-guard/` package puts that check in front of an Aomi agent that can move
funds, so a transfer to a sanctioned wallet is refused before any signature.

Original repo: `maxxexee/aml-compliance-agent` (copied here without secrets,
build output, or node modules).

## What it does

The guard checks twice:

1. **Preflight.** Before the Aomi agent starts, every `0x` address in the
   request text is sent to the R3nzo MCP server `check_wallet`. Any verdict
   other than `APPROVE` stops the run with exit code `2`. No Aomi session is
   created and no transaction is staged.
2. **Commit review.** After the agent proposes a transaction, the guard decodes
   the recipient from native transfers and ERC-20 `transfer` / `transferFrom`
   calldata, asks R3nzo again, and rejects the commit on any verdict other than
   `APPROVE`.

The guard holds no key. It cannot sign or broadcast. Its only power is to
refuse, and an MCP error counts as a refusal.

## How it works with Aomi

Aomi's public client exposes Aomi as an MCP server and has no option to attach
an external MCP server to an agent. R3nzo therefore runs as its own stdio MCP
server process next to the agent. The guard is the only path that can hand the
agent's output onward.

```
user request
    |
    v
[1] preflight: pull every 0x address from the request text
    |           R3nzo MCP check_wallet for each one
    +-- not APPROVE --> exit 2, Aomi never starts
    v
[2] Aomi agent runs, emits a Commit (or legacy Action)
    v
[3] commit review: decode recipients, ask R3nzo again
    +-- not APPROVE --> reject the commit, blockedAt: "commit"
    v
    leave the commit pending signature (the guard holds no key)
```

Fail-closed rules:

- An R3nzo MCP error is recorded as `ERROR` and treated as a block.
- A commit whose recipient cannot be decoded is rejected.
- `--skip-preflight` exists only for the commit-review proof. It prints a
  warning and sets `preflightSkipped: true` in the report.

## Files that implement the boundary

| Path | Role |
| --- | --- |
| `aomi-guard/src/r3nzo-mcp.mjs` | Stdio MCP client. Spawns `mcp-server/build/index.js`, calls `check_wallet`. |
| `aomi-guard/src/guard.mjs` | Preflight and commit/action gate around `aomi.agent.run`. |
| `aomi-guard/src/guest-session.mjs` | Guest bearer with a disk cache (`.aomi-guest.json`, gitignored). |
| `aomi-guard/src/test-blocked.mjs` | Blocked-transfer test. Exits non-zero if the guard allows it. |
| `aomi-guard/src/demo.mjs` | Three-step demo: MCP tools, refused transfer, clean transfer reaching Aomi. |
| `aomi-guard/src/prove-commit.mjs` | Commit-review proof against a live Aomi commit. |
| `mcp-server/` | MCP server with 5 tools: `check_wallet`, `check_batch`, `explain_risk`, `get_sanctions`, `get_t3n_status`. |

The full project docs are in `README.md` and `aomi-guard/README.md`.

## How to run it

Requires Node 20 or newer.

```bash
cd projects/r3nzo

# 1. Unit tests for sanctions matching, API key auth, and rate limiting
npm test

# 2. Build the MCP server and run the guard checks
cd mcp-server && npm install && npm run build
cd ../aomi-guard && npm install
npm run mcp:check       # list tools, print verdicts for one blocked and one clean wallet
npm run test:blocked    # sanctioned transfer refused before Aomi starts
npm run demo            # narrated 3-step demo
npm run prove:commit    # commit-review proof (needs a live Aomi guest session)
```

The guard does not load `.env`. It screens against `data/ofac_eth.txt` locally,
so it needs no R3nzo HTTP API and no T3N key. Every verdict therefore shows
`t3n_attested: false`.

Aomi defaults to `https://aomi.chat` with guest identity. Override with
`AOMI_BASE_URL`, `AOMI_SENDER`, `AOMI_CHAIN_ID`, and `AOMI_AGENT`. Each guard
run prints one machine-readable `GUARD_REPORT:{...}` line.

## Proof

Run on 2026-12-22 in this repo copy:

```text
$ npm test
tests 13
pass 13
fail 0

$ npm run mcp:check
TOOLS: check_wallet, check_batch, explain_risk, get_sanctions, get_t3n_status
VERDICT 0x0330070FD38Ec3bB94F58FA55D40368271E9e54A: status BLOCK, risk_score 85
VERDICT 0x0000000000000000000000000000000000000001: status APPROVE, risk_score 0

$ npm run test:blocked
PASS: 0x0330070fd38ec3bb94f58fa55d40368271e9e54a -> BLOCK risk=85
  flag=directly_sanctioned (OFAC Sanctioned Address)
  blockedAt=preflight aomiSessionId=null
```

From the original repo README, not rerun in this copy: `npm run demo`
completed all three steps in 22.5 seconds with a cached guest token, and
`npm run prove:commit` showed a real Aomi commit rejected at commit review
(`blocked=true blockedAt=commit commitsSeen=2 rejected=1`). A live Aomi call
needs a guest session, which is rate-limited per IP.

R3nzo dashboard screenshots are in this project under `docs/assets/`:
`screen-check.png` shows a `BLOCK` verdict with risk score 85, and
`screen-chat.png` shows the compliance chat.

## Limits

- Calldata coverage is narrow: native transfers and ERC-20 `transfer` /
  `transferFrom`. Other contract calls are screened by target address only.
- The commit-review block was proven only with preflight switched off, because
  preflight normally catches the sanctioned address first.
- `t3n_attested: false` unless `T3N_API_KEY` is passed into the MCP server
  environment, and the MCP server does not load `.env`.
- The T3N account has zero credits, so the R3nzo API uses the JavaScript
  fallback engine.
