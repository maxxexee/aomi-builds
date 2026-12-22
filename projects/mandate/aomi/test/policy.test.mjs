import assert from "node:assert/strict";
import test from "node:test";
import { evaluateSpend, parseUnits } from "../src/policy.mjs";
import { NOW, fixtureMandate, keys } from "./support/fixture.mjs";

test("allows a payment inside every limit", () => {
  const verdict = evaluateSpend({
    mandate: fixtureMandate(),
    recipient: keys.merchant,
    amount: 1_500_000n,
    now: NOW,
  });
  assert.equal(verdict.allowed, true);
  assert.equal(verdict.code, "OK");
  assert.equal(verdict.projected.spentInPeriod, 1_500_000n);
  assert.equal(verdict.projected.remainingInPeriod, 3_500_000n);
});

test("rejects a recipient outside the allowlist first", () => {
  const verdict = evaluateSpend({
    mandate: fixtureMandate(),
    recipient: keys.unlistedRecipient,
    amount: 1_500_000n,
    now: NOW,
  });
  assert.equal(verdict.allowed, false);
  assert.equal(verdict.code, "NotAllowlisted");
});

test("rejects a payment above per_payment_cap", () => {
  const verdict = evaluateSpend({
    mandate: fixtureMandate(),
    recipient: keys.merchant,
    amount: 2_000_001n,
    now: NOW,
  });
  assert.equal(verdict.allowed, false);
  assert.equal(verdict.code, "CapExceeded");
});

test("rejects a zero payment", () => {
  const verdict = evaluateSpend({
    mandate: fixtureMandate(),
    recipient: keys.merchant,
    amount: 0n,
    now: NOW,
  });
  assert.equal(verdict.code, "ZeroAmount");
});

test("rejects after expiry", () => {
  const mandate = fixtureMandate({ expiresAt: NOW - 1 });
  const verdict = evaluateSpend({ mandate, recipient: keys.merchant, amount: 1n, now: NOW });
  assert.equal(verdict.code, "Expired");
});

test("counts spend across the period", () => {
  const mandate = fixtureMandate({ spentInPeriod: 4_000_000n });
  const verdict = evaluateSpend({ mandate, recipient: keys.merchant, amount: 1_500_000n, now: NOW });
  assert.equal(verdict.allowed, false);
  assert.equal(verdict.code, "PeriodExhausted");
});

test("rolls the period over once it has elapsed", () => {
  const mandate = fixtureMandate({ spentInPeriod: 5_000_000n, periodStart: NOW - 100_000 });
  const verdict = evaluateSpend({ mandate, recipient: keys.merchant, amount: 1_500_000n, now: NOW });
  assert.equal(verdict.allowed, true);
  assert.equal(verdict.projected.periodStart, NOW);
  assert.equal(verdict.projected.spentInPeriod, 1_500_000n);
});

test("parses decimal amounts without floating point", () => {
  assert.equal(parseUnits("1.5", 6), 1_500_000n);
  assert.equal(parseUnits("2", 6), 2_000_000n);
  assert.equal(parseUnits("0.000001", 6), 1n);
  assert.throws(() => parseUnits("1.1234567", 6), /decimal places/);
  assert.throws(() => parseUnits("-1", 6), /invalid decimal amount/);
});
