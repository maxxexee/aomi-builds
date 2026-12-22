import assert from "node:assert/strict";
import test from "node:test";
import { evaluatePayment, formatMicro, toMicro } from "../src/policy.mjs";
import { MERCHANT, OTHER, fixtureVault } from "./support/fixture.mjs";

test("allows a payment inside the vault caps", () => {
  const verdict = evaluatePayment({ vault: fixtureVault(), amountUsdm: "1.5", payTo: MERCHANT });
  assert.equal(verdict.allowed, true);
  assert.equal(verdict.code, "OK");
  assert.equal(verdict.remainingAfterUsdm, "7.000000");
});

test("kills a payee that is not allowlisted", () => {
  const verdict = evaluatePayment({ vault: fixtureVault(), amountUsdm: "1", payTo: OTHER });
  assert.equal(verdict.allowed, false);
  assert.equal(verdict.code, "merchant_not_allowed");
});

test("blocks a payment above the per-payment cap", () => {
  const verdict = evaluatePayment({ vault: fixtureVault(), amountUsdm: "2.5", payTo: MERCHANT });
  assert.equal(verdict.allowed, false);
  assert.equal(verdict.code, "per_payment_cap");
});

test("blocks a payment above the remaining daily cap", () => {
  const vault = fixtureVault({
    spend: { spentUsdm: "9.5", remainingUsdm: "0.5" },
  });
  const verdict = evaluatePayment({ vault, amountUsdm: "1", payTo: MERCHANT });
  assert.equal(verdict.code, "daily_cap");
});

test("blocks a payment above the vault balance", () => {
  const vault = fixtureVault({
    balance: { usdm: "1.000000", ada: "25.0" },
    spend: { spentUsdm: "0", remainingUsdm: "9.000000" },
  });
  const verdict = evaluatePayment({ vault, amountUsdm: "1.5", payTo: MERCHANT });
  assert.equal(verdict.code, "insufficient_balance");
});

test("blocks a frozen vault", () => {
  const vault = fixtureVault({ status: "frozen" });
  const verdict = evaluatePayment({ vault, amountUsdm: "1", payTo: MERCHANT });
  assert.equal(verdict.code, "vault_frozen");
});

test("blocks a vault with no policy", () => {
  const vault = fixtureVault({ policy: null });
  const verdict = evaluatePayment({ vault, amountUsdm: "1", payTo: MERCHANT });
  assert.equal(verdict.code, "vault_unavailable");
});

test("parses USDM strings into micro units", () => {
  assert.equal(toMicro("2.000000"), 2_000_000n);
  assert.equal(toMicro("0.000001"), 1n);
  assert.equal(toMicro(1.5), 1_500_000n);
  assert.equal(formatMicro(7_000_000n), "7.000000");
  assert.throws(() => toMicro("1.1234567"), /invalid USDM amount/);
  assert.throws(() => toMicro("abc"), /invalid USDM amount/);
});
