# Aomi primer for this repo

Source: aomi.dev docs and `@aomi-labs/client@0.11.2` types/README.

## What Aomi is

A hosted execution harness for onchain finance. It turns intent or raw calls
into transactions, simulates them on a fork of live chain state, and hands them
to a wallet for signature. No private key leaves the user.

Chains listed on aomi.dev: Ethereum, Arbitrum One, OP Mainnet, Base, Polygon,
Linea, Monad, Robinhood Chain, MegaETH, Solana. Cardano is not supported.

## Surfaces used here

- **Client SDK** (`@aomi-labs/client`): `Aomi`, `aomi.agent.run`, commit and
  action events, session commit rejection. Used by `projects/mandate/aomi/src/aomi-gate.mjs`.
- **SVM action requests**: `type: "execute_svm"` with `transactions[].instructions[]`.
  Each instruction has `program_id`, `accounts`, and `data_base64`. The Mandate
  gate decodes System and SPL Token transfers from this shape.
- **MCP**: Aomi ships a hosted MCP server at `https://mcp.aomi.dev/`. The
  Glasswing bridge is a stdio MCP server, which any MCP-capable agent, including
  one driving Aomi, can call.

## Commit model

The agent proposes; the caller or a human signs. On EVM and SVM a commit is
explicit. A blocked commit can be rejected on the session
(`run.session.commits.reject(commit_id)`), and the gate never receives a key.

## Auth modes

Guest (anonymous), OAuth device flow, wallet sign-in (SIWE or SIWS), bearer
token, and server project key. Guest sign-in is rate-limited per IP. For a live
demo, cache the guest token or sign in with a wallet or project key.

## Links

- https://aomi.dev/docs/integrate/client-sdk
- https://aomi.dev/docs/integrate/signing-and-commits
- https://aomi.dev/docs/integrate/overview
- https://aomi.dev/docs/concepts/patterns
- https://aomi.dev/docs/guides/hackathon
