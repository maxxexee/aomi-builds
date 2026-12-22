import assert from "node:assert/strict";
import test from "node:test";
import { createGlasswingClient } from "../src/glasswing-client.mjs";
import { createGlasswingTools } from "../src/tools.mjs";
import { MERCHANT, VAULT, fakeResponse, fixtureVault } from "./support/fixture.mjs";

function fakeClient(vault = fixtureVault()) {
  const calls = [];
  return {
    calls,
    async getVault(address) {
      calls.push(["getVault", address]);
      return vault;
    },
    async listPayments(address, limit) {
      calls.push(["listPayments", address, limit]);
      return { payments: [{ id: "p1", merchantName: "Merchant", amountUsdm: "1.500000", status: "settled" }] };
    },
    async payDemo() {
      calls.push(["payDemo"]);
      return { txHash: "abc123", explorerUrl: null };
    },
  };
}

test("glasswing_vault_status returns the cap summary", async () => {
  const tools = createGlasswingTools({ client: fakeClient() });
  const status = await tools.vault_status.run({ vault: VAULT });
  assert.equal(status.address, VAULT);
  assert.equal(status.policy.perPaymentUsdm, "2.000000");
  assert.equal(status.spend.remainingUsdm, "8.500000");
});

test("glasswing_check_payment returns a block decision with the API error code", async () => {
  const tools = createGlasswingTools({ client: fakeClient() });
  const result = await tools.check_payment.run({ vault: VAULT, amountUsdm: "2.5", payTo: MERCHANT });
  assert.equal(result.verdict.allowed, false);
  assert.equal(result.verdict.code, "per_payment_cap");
});

test("glasswing_pay_demo calls the demo endpoint", async () => {
  const client = fakeClient();
  const tools = createGlasswingTools({ client });
  const result = await tools.pay_demo.run({});
  assert.equal(result.txHash, "abc123");
  assert.deepEqual(client.calls, [["payDemo"]]);
});

test("glasswing_list_payments passes the limit through", async () => {
  const client = fakeClient();
  const tools = createGlasswingTools({ client });
  const result = await tools.list_payments.run({ vault: VAULT, limit: 5 });
  assert.equal(result.payments.length, 1);
  assert.deepEqual(client.calls, [["listPayments", VAULT, 5]]);
});

test("client maps API errors into Error with code and status", async () => {
  const client = createGlasswingClient({
    baseUrl: "http://example.test/",
    fetchImpl: async (url) => {
      assert.equal(url, `http://example.test/api/vaults/${VAULT}`);
      return fakeResponse(422, { error: { code: "per_payment_cap", message: "The payment exceeds the per payment cap" } });
    },
  });
  await assert.rejects(client.getVault(VAULT), (error) => {
    assert.equal(error.code, "per_payment_cap");
    assert.equal(error.status, 422);
    return true;
  });
});

test("client posts JSON to the demo pay route", async () => {
  const seen = [];
  const client = createGlasswingClient({
    baseUrl: "http://example.test",
    fetchImpl: async (url, options) => {
      seen.push([url, options.method, options.body]);
      return fakeResponse(200, { txHash: "deadbeef" });
    },
  });
  const result = await client.payDemo();
  assert.equal(result.txHash, "deadbeef");
  assert.deepEqual(seen, [["http://example.test/api/demo/pay", "POST", "{}"]]);
});
