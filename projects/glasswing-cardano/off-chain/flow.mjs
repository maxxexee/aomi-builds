// Drives the hosted app in a real browser with a CIP-30 shim that signs with a
// local mnemonic. Temporary harness: not part of the build.
import { readFileSync } from "node:fs";

import { chromium } from "playwright";
import { MeshWallet, deserializeAddress } from "@meshsdk/core";

const MNEMONIC = (
  process.env.FLOW_MNEMONIC_FILE
    ? readFileSync(process.env.FLOW_MNEMONIC_FILE, "utf8")
    : (process.env.GLASSWING_TEST_MNEMONIC ?? "")
).trim();
const URL = process.env.FLOW_URL ?? "https://glasswing-live.brimble.app/app/";
const MERCHANT =
  process.env.FLOW_MERCHANT ??
  "addr_test1qpds4pd93947n2dwt9e06z3qkgaarsajdrg77vty7y0zrewusf76rq2086wl9dg3qzedreuqswlq2x7c2nra7fura2yqqkd8tt";

async function main() {
  const words = MNEMONIC === "" ? MeshWallet.brew(false) : MNEMONIC.split(/\s+/);
  const wallet = new MeshWallet({ networkId: 0, key: { type: "mnemonic", words } });
  await wallet.init();
  const bech = (await wallet.getUnusedAddresses())[0];
  // CIP-30 answers with the raw address bytes. Build them from the key hashes a
  // base address carries, so no bech32 library is needed here.
  const parts = deserializeAddress(bech);
  const hex = parts.stakeCredentialHash
    ? `00${parts.pubKeyHash}${parts.stakeCredentialHash}`
    : `60${parts.pubKeyHash}`;
  console.log(`[wallet] ${bech}${MNEMONIC === "" ? " (brewed, unfunded)" : ""}`);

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
  page.on("console", (message) => {
    const text = message.text();
    if (message.type() === "error") console.log(`[page error] ${text.slice(0, 200)}`);
  });
  page.on("response", async (response) => {
    if (response.status() < 400) return;
    const body = await response.text().catch(() => "");
    console.log(`[http ${response.status()}] ${response.url()} ${body.replace(/\s+/g, " ").slice(0, 500)}`);
  });

  await page.goto(`${URL}#/new`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Connect wallet" }).click();
  await page.getByRole("button", { name: "Glasswing Test" }).click();
  await page.waitForSelector("text=Continue to the agent key", { timeout: 20000 });
  console.log("[ui] connected");

  await page.getByLabel("Merchant 1 address").fill(MERCHANT);
  await page.getByLabel("Merchant 1 name").fill("Test merchant");
  await page.getByRole("button", { name: "Continue to the agent key" }).click();
  await page.getByRole("button", { name: "Generate agent key" }).click();
  await page.getByRole("checkbox").check();
  console.log("[ui] agent key generated");
  await page.screenshot({ path: "/tmp/flow-agent.png", fullPage: true });

  await page.getByRole("button", { name: "Sign the four transactions" }).click();

  let lastSeedClick = -20;
  for (let tick = 0; tick < 320; tick += 1) {
    const line = await page.locator(".progress-line").innerText().catch(() => "");
    const notice = await page.locator(".notice").innerText().catch(() => "");
    const state = await page.locator(".step-state").allInnerTexts().catch(() => []);
    const clean = (value) => value.replace(/\s+/g, " ").trim().slice(0, 400);
    console.log(`[t${tick}] ${clean(line)} | ${state.join(",")} | ${clean(notice)}`);
    if (page.url().includes("#/vault/")) {
      console.log(`[done] ${page.url()}`);
      break;
    }
    const seeds = page.getByRole("button", { name: /Make the two UTxOs|Check the split again/ });
    if (tick > lastSeedClick + 6 && (await seeds.count()) > 0) {
      lastSeedClick = tick;
      console.log("[ui] pressing the seed button");
      await seeds.first().click().catch(() => {});
    }
    await page.waitForTimeout(1500);
  }

  await page.screenshot({ path: "/tmp/flow-end.png", fullPage: true });
  await browser.close();
}

main().catch((error) => {
  console.error(`[fail] ${error instanceof Error ? error.message : error}`);
  process.exit(1);
});
