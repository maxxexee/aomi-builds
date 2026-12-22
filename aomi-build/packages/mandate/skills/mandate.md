# Mandate policy vault on Solana

Mandate is an Anchor program that holds SPL tokens in a vault PDA. The owner
sets the policy. An agent key may only call `spend`, and the program enforces
every limit on chain. The vault is the authority, not the agent.

Program id: `9izrkU3aCb3KxAcfzErm91GCSnyFEsqTkQHgKWb4hTYN` (devnet in this
repo; confirm the cluster before you act).

## When to use

Use this package when the person asks to pay from a Mandate vault, or asks
whether a payment is allowed by a Mandate policy. Do not use it for a normal
wallet transfer that is not tied to a mandate.

## Steps

1. Ask for or read the mandate account, the vault token account, and the
   recipient token account. The mandate PDA seeds are `["mandate", owner, agent]`.
2. Before staging anything, read the mandate account and check the policy:
   - `owner` and `agent` match the accounts you will use.
   - The recipient owner is on the allowlist.
   - `amount` is not zero and is at or below the per-payment cap.
   - The running period spend plus `amount` is at or below the period cap.
   - The current time is before `expires_at`.
3. Stage `spend` on `mandate` with the `amount` in base units. Account order:
   `agent` (signer), `owner`, `mandate`, `vault`, `recipient_token`,
   `token_program`. The recipient token account must use the same mint as the
   vault.
4. Simulate the staged transaction. If the program would return
   `NotAllowlisted`, `CapExceeded`, `PeriodExhausted`, `Expired`, or
   `ZeroAmount`, fix the request or stop. Do not retry around a policy error.
5. Leave the transaction for the person to sign. Never claim it was sent until
   a signature confirms it.

## Rules

- Never stage `create_mandate`, `update_policy`, `add_recipient`,
  `remove_recipient`, or `revoke` from this package. Only `spend` is allowed.
- Never ask for a private key or seed phrase. The person signs in their wallet.
- The program re-checks every limit at execution time, so a payment that fits
  only in your calculation is still refused on chain.
- A rejected payment is a normal result. Report the program error name plainly.

## Reference

The full integration, tests, and the Node commit gate live in the
`aomi-builds` repo under `projects/mandate`.
