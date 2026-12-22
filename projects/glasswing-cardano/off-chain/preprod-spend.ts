import { readFileSync } from "node:fs";

import { MeshWallet } from "@meshsdk/core";

/** One real preprod spend from the vault the create script made. */

const API = "https://glasswing-live.brimble.app";
const VAULT = readFileSync(".data/last-vault.txt", "utf8").trim();
const MERCHANT =
  "addr_test1qqcm3ut4d7gsep9c7q4ufcfgjnpp9uf86g4nkfmrjas6j6486skvlpv7vhjkd3ds8jfshtpvrpldzdzauve3rf8650zqp29uwk";
const ASSET =
  "e675b46e4d2242c991a8932a99db3044e80515ae14b4c4ccf6b3f4c9.0014df10745553444d";

async function call<T>(path: string, body?: unknown): Promise<{ status: number; body: T }> {
  const response = await fetch(`${API}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as T };
}

const words = (JSON.parse(readFileSync(".data/preprod-agent-create.json", "utf8")) as {
  words: string[];
}).words;
const agent = new MeshWallet({ networkId: 0, key: { type: "mnemonic", words } });
await agent.init();
const agentAddress = await agent.getChangeAddress();

const requirement = {
  scheme: "exact",
  network: "cardano:preprod",
  amount: "1500000",
  asset: ASSET,
  payTo: MERCHANT,
  maxTimeoutSeconds: 60,
  extra: {},
};

const spend = await call<{ tx: { cbor: string; hash: string }; fee: { bps: number } }>(
  `/api/vaults/${VAULT}/spend`,
  { merchantUrl: "https://merchant.example/premium", requirement },
);
if (spend.status !== 200) throw new Error(JSON.stringify(spend.body));
console.log(`[build] ${spend.body.tx.cbor.length / 2} bytes, fee ${spend.body.fee.bps} bps`);

const signed = await agent.signTx(spend.body.tx.cbor, true);
// The browser posts with wait:false, so the API answers at once and sends
// behind the response. A held request is what the proxy cut with a 502.
const sentResponse = await fetch(`${API}/api/tx/submit`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ cbor: signed, address: VAULT, wait: false }),
});
const sentText = await sentResponse.text();
console.log(`[submit] HTTP ${sentResponse.status}: ${sentText.slice(0, 300)}`);

let confirmed = false;
for (let attempt = 0; attempt < 20 && !confirmed; attempt += 1) {
  await new Promise((resolve) => setTimeout(resolve, 4_000));
  const status = await call<{ confirmed: boolean; failed?: string | null }>("/api/tx/status", {
    txHash: spend.body.tx.hash,
    address: VAULT,
  });
  confirmed = status.body.confirmed;
  if (status.body.failed) {
    console.log(`[status] failed: ${status.body.failed}`);
    break;
  }
  if (!confirmed) console.log(`[status] attempt ${attempt + 1}: not indexed`);
}
console.log(`[status] confirmed ${confirmed}`);

const view = await call<{
  balance: { usdm: string; ada: string };
  spend: { spentUsdm: string; remainingUsdm: string } | null;
}>(`/api/vaults/${VAULT}`);
console.log(
  `[read] ${view.body.balance.usdm} USDM, spent ${view.body.spend?.spentUsdm}, left ${view.body.spend?.remainingUsdm}`,
);
console.log(`[agent] ${agentAddress}`);
