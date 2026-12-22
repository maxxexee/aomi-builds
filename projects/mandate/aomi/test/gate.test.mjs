import assert from "node:assert/strict";
import test from "node:test";
import { screenRequest } from "../src/gate.mjs";
import { spendInstructionDiscriminator } from "../src/mandate.mjs";
import {
  NOW,
  computeBudgetIx,
  executeSvmRequest,
  fixtureMandate,
  keys,
  splTransferCheckedIx,
  splTransferIx,
  systemTransferIx,
  tokenAccountResolver,
  unknownProgramIx,
} from "./support/fixture.mjs";

function screen(instructions, overrides = {}) {
  return screenRequest({
    request: executeSvmRequest(instructions),
    mandate: fixtureMandate(),
    vault: keys.vault,
    now: NOW,
    resolveTokenAccount: tokenAccountResolver(),
    ...overrides,
  });
}

test("allows an inside-policy SPL transfer and builds the spend route", async () => {
  const report = await screen([
    splTransferIx({ source: keys.vault, destination: keys.merchantToken, authority: keys.agent, amount: 1_500_000n }),
  ]);
  assert.equal(report.allowed, true);
  assert.equal(report.blockedAt, null);
  assert.equal(report.decisions[0].recipient, keys.merchant);
  assert.equal(report.route.length, 1);
  const route = report.route[0];
  assert.equal(route.keys[0].pubkey, keys.agent);
  assert.equal(route.keys[1].pubkey, keys.owner);
  assert.equal(route.keys[4].pubkey, keys.merchantToken);
  const data = Buffer.from(route.dataBase64, "base64");
  assert.equal(data.subarray(0, 8).equals(spendInstructionDiscriminator()), true);
  assert.equal(data.readBigUInt64LE(8), 1_500_000n);
});

test("blocks a transfer above the per-payment cap", async () => {
  const report = await screen([
    splTransferIx({ source: keys.vault, destination: keys.merchantToken, authority: keys.agent, amount: 2_500_000n }),
  ]);
  assert.equal(report.allowed, false);
  assert.equal(report.code, "CapExceeded");
  assert.equal(report.route.length, 0);
});

test("blocks a transfer to an unlisted recipient", async () => {
  const report = await screen([
    splTransferIx({ source: keys.vault, destination: keys.unlistedToken, authority: keys.agent, amount: 1n }),
  ]);
  assert.equal(report.allowed, false);
  assert.equal(report.code, "NotAllowlisted");
});

test("blocks a transfer in the wrong mint", async () => {
  const report = await screen([
    splTransferCheckedIx({
      source: keys.vault,
      mint: keys.wrongMint,
      destination: keys.wrongMintToken,
      authority: keys.agent,
      amount: 1n,
    }),
  ]);
  assert.equal(report.allowed, false);
  assert.equal(report.code, "WrongMint");
});

test("blocks native SOL transfers", async () => {
  const report = await screen([systemTransferIx({ source: keys.agent, destination: keys.merchant, lamports: 1n })]);
  assert.equal(report.allowed, false);
  assert.equal(report.code, "UnsupportedAsset");
});

test("blocks an unknown token account", async () => {
  const report = await screen([
    splTransferIx({ source: keys.vault, destination: keys.agent, authority: keys.agent, amount: 1n }),
  ]);
  assert.equal(report.allowed, false);
  assert.equal(report.code, "UnresolvedTokenAccount");
});

test("fails closed on an unknown program", async () => {
  const report = await screen([unknownProgramIx()]);
  assert.equal(report.allowed, false);
  assert.equal(report.code, "UnrecognizedInstruction");
});

test("fails closed when no transfer is present", async () => {
  const report = await screen([computeBudgetIx()]);
  assert.equal(report.allowed, false);
  assert.equal(report.code, "NoPaymentsFound");
});

test("fails closed on a non-SVM request", async () => {
  const report = await screenRequest({
    request: { type: "execute_evm", transactions: [] },
    mandate: fixtureMandate(),
    vault: keys.vault,
    now: NOW,
    resolveTokenAccount: tokenAccountResolver(),
  });
  assert.equal(report.allowed, false);
  assert.equal(report.code, "UnsupportedRequest");
});

test("accounts for earlier transfers in the same request", async () => {
  const report = await screen([
    splTransferIx({ source: keys.vault, destination: keys.merchantToken, authority: keys.agent, amount: 2_000_000n }),
    splTransferIx({ source: keys.vault, destination: keys.otherToken, authority: keys.agent, amount: 2_000_000n }),
    splTransferIx({ source: keys.vault, destination: keys.merchantToken, authority: keys.agent, amount: 2_000_000n }),
  ]);
  assert.equal(report.allowed, false);
  assert.equal(report.code, "PeriodExhausted");
  assert.equal(report.decisions[0].allowed, true);
  assert.equal(report.decisions[1].allowed, true);
  assert.equal(report.decisions[2].allowed, false);
  assert.equal(report.route.length, 0);
});
