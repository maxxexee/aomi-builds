// Forces one refused submit in the hosted app and reports what the page does.
// Temporary harness: not part of the build.
import { readFileSync } from "node:fs";

import { chromium } from "playwright";
import { MeshWallet, deserializeAddress } from "@meshsdk/core";

const MNEMONIC = readFileSync(process.env.FLOW_MNEMONIC_FILE, "utf8").trim();
const URL = process.env.FLOW_URL ?? "https://glasswing-live.brimble.app/app/";
const MERCHANT =
  "addr_test1qpds4pd93947n2dwt9e06z3qkgaarsajdrg77vty7y0zrewusf76rq2086wl9dg3qzedreuqswlq2x7c2nra7fura2yqqkd8tt";
// The node's own words for a rejected script spend.
const REFUSAL = {
  error: "chain_rejected",
  message:
    "spend: script evaluation failed: Spend[2] failed: Error evaluated script: 5fc4aad67c6f0a9622395",
};

async function main() {
  const wallet = new MeshWallet({
    networkId: 0,
    key: { type: "mnemonic", words: MNEMONIC.split(/\s+/) },
  });
  await wallet.init();
  const bech = (await wallet.getUnusedAddresses())[0];
  const parts = deserializeAddress(bech);
  const hex = `00${parts.pubKeyHash}${parts.stakeCredentialHash}`;

  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.exposeFunction("__signTx", (cbor) => wallet.signTx(cbor, true));
  await page.addInitScript(
    ({ hex }) => {
      window.cardano = {
        glasswingtest: {
          name: "Glasswing Test",
          icon: "",
          apiVersion: "0.1.0",
          enable: async () => ({
            getNetworkId: async () => 0,
            getUsedAddresses: async () => [hex],
            getUnusedAddresses: async () => [hex],
            signTx: async (tx) => window.__signTx(tx),
          }),
        },
      };
    },
    { hex },
  );

  // Submit 1 is the seed split, which must really happen. Submit 2 is the first
  // create step, and it is answered with a node refusal.
  let submits = 0;
  let refusedAt = 0;
  let statusCalls = 0;
  page.on("request", (request) => {
    if (request.url().includes("/api/tx/status")) statusCalls += 1;
  });
  await page.route("**/api/tx/submit", async (route) => {
    submits += 1;
    if (submits === 2) {
      refusedAt = Date.now();
      console.log("[hook] answering submit 2 with chain_rejected");
      await route.fulfill({
        status: 502,
        contentType: "application/json",
        body: JSON.stringify(REFUSAL),
      });
      return;
    }
    await route.continue();
  });

  await page.goto(`${URL}#/new`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Connect wallet" }).click();
  await page.getByRole("button", { name: "Glasswing Test" }).click();
  await page.waitForSelector("text=Continue to the agent key", { timeout: 20000 });
  await page.getByLabel("Merchant 1 address").fill(MERCHANT);
  await page.getByLabel("Merchant 1 name").fill("Test merchant");
  await page.getByRole("button", { name: "Continue to the agent key" }).click();
  await page.getByRole("button", { name: "Generate agent key" }).click();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Sign the four transactions" }).click();

  let seedPressed = false;
  let stoppedAfter = -1;
  const started = Date.now();
  while (Date.now() - started < 240_000) {
    const seeds = page.getByRole("button", { name: /Make the two UTxOs|Check the split again/ });
    if (!seedPressed && (await seeds.count()) > 0) {
      seedPressed = true;
      console.log("[ui] pressing the seed button");
      await seeds.first().click().catch(() => {});
    }
    const notice = await page.locator(".notice").innerText().catch(() => "");
    const rows = await page.locator(".step-state").allInnerTexts().catch(() => []);
    const line = await page.locator(".progress-line").innerText().catch(() => "");
    if (notice.includes("refused") && refusedAt > 0 && stoppedAfter < 0) {
      stoppedAfter = Date.now() - refusedAt;
      console.log(`[result] page stopped ${stoppedAfter} ms after the refusal`);
      console.log(`[result] rows: ${rows.join(",")}`);
      console.log(`[result] notice: ${notice.replace(/\s+/g, " ").slice(0, 400)}`);
      const before = statusCalls;
      await page.waitForTimeout(20_000);
      console.log(`[result] status polls in the next 20 s: ${statusCalls - before}`);
      console.log(`[result] line then: ${line.replace(/\s+/g, " ").slice(0, 120)}`);
      await page.screenshot({ path: "/tmp/refusal.png", fullPage: true });
      break;
    }
    await page.waitForTimeout(500);
  }
  if (stoppedAfter < 0) {
    const notice = await page.locator(".notice").innerText().catch(() => "");
    console.log(`[result] no refusal notice. submits=${submits}`);
    console.log(`[result] notice now: ${notice.replace(/\s+/g, " ").slice(0, 400)}`);
    await page.screenshot({ path: "/tmp/refusal.png", fullPage: true });
  }
  await browser.close();
}

main().catch((error) => {
  console.error(`[fail] ${error instanceof Error ? error.message : error}`);
  process.exit(1);
});
