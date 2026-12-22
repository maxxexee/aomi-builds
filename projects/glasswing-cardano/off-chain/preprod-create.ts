import { readFileSync, writeFileSync } from "node:fs";

import { MeshWallet } from "@meshsdk/core";

/** One real preprod create through the hosted API, signed by the owner key. */

const API = "https://glasswing-live.brimble.app";
const MERCHANT =
  "addr_test1qqcm3ut4d7gsep9c7q4ufcfgjnpp9uf86g4nkfmrjas6j6486skvlpv7vhjkd3ds8jfshtpvrpldzdzauve3rf8650zqp29uwk";

type Reply<T> = { status: number; body: T };

async function call<T>(path: string, body?: unknown): Promise<Reply<T>> {
  const response = await fetch(`${API}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as T };
}

const adminWords = (JSON.parse(readFileSync(".data/preprod-admin.json", "utf8")) as {
  words: string[];
}).words;
const admin = new MeshWallet({ networkId: 0, key: { type: "mnemonic", words: adminWords } });
await admin.init();
const adminAddress = await admin.getChangeAddress();

const words = MeshWallet.brew();
if (!Array.isArray(words)) throw new Error("no mnemonic");
const agent = new MeshWallet({ networkId: 0, key: { type: "mnemonic", words } });
await agent.init();
const agentAddress = await agent.getChangeAddress();
writeFileSync(
  ".data/preprod-agent-create.json",
  `${JSON.stringify({ words }, null, 2)}\n`,
  { mode: 0o600 },
);

console.log(`[admin] ${adminAddress}`);
console.log(`[agent] ${agentAddress}`);

async function submit(cbor: string): Promise<string> {
  const signed = await admin.signTx(cbor, true);
  const reply = await call<{ txHash: string; confirmed: boolean }>("/api/tx/submit", {
    cbor: signed,
    address: adminAddress,
    wait: true,
  });
  if (reply.status !== 200) throw new Error(JSON.stringify(reply.body));
  if (!reply.body.confirmed) throw new Error("not confirmed within 90 seconds");
  return reply.body.txHash;
}

const input = {
  adminAddress,
  agentAddress,
  config: {
    perPaymentUsdm: "2.000000",
    dailyUsdm: "10.000000",
    windowHours: 24,
    allowlist: [{ address: MERCHANT, name: "Merchant" }],
  },
  depositUsdm: "20.000000",
};

let draft = await call<{ draft: string; error?: string; message?: string }>(
  "/api/vaults/draft",
  input,
);
if (draft.status === 400) {
  console.log(`[draft] ${JSON.stringify(draft.body)}`);
  const split = await call<{ tx: { cbor: string } }>("/api/vaults/seeds", { adminAddress });
  if (split.status !== 200) throw new Error(JSON.stringify(split.body));
  await submit(split.body.tx.cbor);
  console.log("[split] confirmed");
  await new Promise((resolve) => setTimeout(resolve, 6_000));
  draft = await call("/api/vaults/draft", input);
}
if (draft.status !== 200) throw new Error(JSON.stringify(draft.body));
const draftId = (draft.body as { draft: string }).draft;

const plan = await call<{
  txs: { cbor: string; hash: string }[];
  address: string;
  completed?: boolean;
} > ("/api/vaults/create", { draft: draftId });
if (plan.status !== 200) throw new Error(JSON.stringify(plan.body));
writeFileSync(".data/last-vault.txt", `${plan.body.address}\n`);
console.log(`[plan] ${plan.body.txs.length} transactions, vault ${plan.body.address}`);

for (const [index, tx] of plan.body.txs.entries()) {
  const size = tx.cbor.length / 2;
  const hash = await submit(tx.cbor);
  console.log(`[tx ${index + 1}] ${size} bytes ${hash}`);
}

const view = await call<{
  status: string;
  balance: { usdm: string; ada: string };
  policy: { perPaymentUsdm: string } | null;
}>(`/api/vaults/${plan.body.address}`);
console.log(
  `[read] ${view.body.status} ${view.body.balance.usdm} USDM, ${view.body.balance.ada} ADA, cap ${view.body.policy?.perPaymentUsdm}`,
);
