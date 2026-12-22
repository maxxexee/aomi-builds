// Gate an Aomi Solana payment request against a Mandate policy.
//
// Allowed payments come back with a ready `mandate.spend` instruction that the
// agent key signs. Blocked payments carry the same error names the on-chain
// program uses (CapExceeded, NotAllowlisted, PeriodExhausted, Expired).

import { extractTransfers } from "./aomi-svm.mjs";
import { deriveMandatePda, encodeSpendInstruction, TOKEN_PROGRAM_ID } from "./mandate.mjs";
import { evaluateSpend } from "./policy.mjs";

function block(code, message, extra = {}) {
  return { allowed: false, blockedAt: "request", code, message, decisions: [], route: [], ...extra };
}

function decisionFromTransfer(transfer, extra) {
  return {
    kind: transfer.kind,
    source: transfer.source ?? null,
    destination: transfer.destination ?? null,
    amount: transfer.amount.toString(),
    ...extra,
  };
}

async function resolveSplTransfer(transfer, resolveTokenAccount, mandate) {
  const resolved = await resolveTokenAccount(transfer.destination);
  if (!resolved?.owner) {
    throw new Error(`could not resolve the owner of token account ${transfer.destination}`);
  }
  const mint = transfer.mint ?? resolved.mint;
  return { recipient: resolved.owner, mint, wrongMint: mint !== mandate.mint };
}

function buildRoute({ transfer, mandate, vault, tokenProgram }) {
  const instruction = encodeSpendInstruction({
    agent: mandate.agent,
    owner: mandate.owner,
    mandate: deriveMandatePda({ owner: mandate.owner, agent: mandate.agent }).address,
    vault,
    recipientToken: transfer.destination,
    amount: transfer.amount,
    tokenProgram,
  });
  return {
    transfer: { destination: transfer.destination, amount: transfer.amount.toString() },
    programId: instruction.programId,
    keys: instruction.keys,
    dataBase64: instruction.data.toString("base64"),
  };
}

async function decideTransfer({ transfer, mandate, working, now, resolveTokenAccount, vault, route, tokenProgram }) {
  if (transfer.kind === "sol-transfer") {
    const decision = decisionFromTransfer(transfer, {
      recipient: transfer.destination,
      mint: null,
      allowed: false,
      code: "UnsupportedAsset",
      message: "mandate vaults hold SPL tokens; native SOL cannot be routed through a mandate",
    });
    return { decision, blocked: true };
  }

  let resolved;
  try {
    resolved = await resolveSplTransfer(transfer, resolveTokenAccount, mandate);
  } catch (error) {
    const decision = decisionFromTransfer(transfer, {
      recipient: null,
      mint: null,
      allowed: false,
      code: "UnresolvedTokenAccount",
      message: String(error?.message ?? error),
    });
    return { decision, blocked: true };
  }

  if (resolved.wrongMint) {
    const decision = decisionFromTransfer(transfer, {
      recipient: resolved.recipient,
      mint: resolved.mint,
      allowed: false,
      code: "WrongMint",
      message: `mandate controls ${mandate.mint}, not ${resolved.mint}`,
    });
    return { decision, blocked: true };
  }

  const verdict = evaluateSpend({ mandate: working, recipient: resolved.recipient, amount: transfer.amount, now });
  const decision = decisionFromTransfer(transfer, {
    recipient: resolved.recipient,
    mint: resolved.mint,
    allowed: verdict.allowed,
    code: verdict.code,
    message: verdict.message,
  });
  if (!verdict.allowed) return { decision, blocked: true };

  working.periodStart = verdict.projected.periodStart;
  working.spentInPeriod = verdict.projected.spentInPeriod;
  decision.remainingInPeriod = verdict.projected.remainingInPeriod.toString();
  route.push(buildRoute({ transfer, mandate, vault, tokenProgram }));
  return { decision, blocked: false };
}

/**
 * Screen an Aomi action request. Fail-closed on any unknown instruction,
 * missing transfer, or unresolved token account.
 *
 * @param {object} input
 * @param {object} input.request Aomi ActionRequest with type execute_svm.
 * @param {object} input.mandate Decoded mandate account (see decodeMandate).
 * @param {string} input.vault Mandate vault token account address.
 * @param {number|Function} [input.now] Unix seconds or a function returning them.
 * @param {Function} input.resolveTokenAccount Async (tokenAccount) => {owner, mint}.
 * @param {string} [input.tokenProgram] SPL token program id.
 * @returns {Promise<object>} Guard report.
 */
export async function screenRequest({
  request,
  mandate,
  vault,
  now = () => Math.floor(Date.now() / 1000),
  resolveTokenAccount,
  tokenProgram = TOKEN_PROGRAM_ID,
}) {
  if (typeof resolveTokenAccount !== "function") {
    throw new TypeError("resolveTokenAccount is required");
  }
  const nowSeconds = typeof now === "function" ? now() : now;
  const { supported, transfers, unrecognized } = extractTransfers(request);

  if (!supported) return block("UnsupportedRequest", "Aomi request is not an execute_svm action");
  if (unrecognized.length > 0) {
    return block("UnrecognizedInstruction", "Aomi request contains an instruction the gate cannot decode", {
      unrecognized,
    });
  }
  if (transfers.length === 0) return block("NoPaymentsFound", "Aomi request contains no value transfer");

  const decisions = [];
  const route = [];
  const working = { ...mandate };
  let firstBlock = null;

  for (const transfer of transfers) {
    const outcome = await decideTransfer({
      transfer,
      mandate,
      working,
      now: nowSeconds,
      resolveTokenAccount,
      vault,
      route,
      tokenProgram,
    });
    decisions.push(outcome.decision);
    if (outcome.blocked) firstBlock ??= outcome.decision;
  }

  if (firstBlock) {
    return {
      allowed: false,
      blockedAt: "request",
      code: firstBlock.code,
      message: firstBlock.message,
      decisions,
      route: [],
    };
  }

  return {
    allowed: true,
    blockedAt: null,
    code: "OK",
    message: "every transfer is inside the mandate policy",
    decisions,
    route,
    projected: {
      spentInPeriod: working.spentInPeriod.toString(),
      remainingInPeriod: (mandate.periodCap - working.spentInPeriod).toString(),
    },
  };
}
