// Live Aomi adapter for Mandate.
//
// Runs an Aomi turn against a devnet mandate. Every execute_svm commit or
// action is screened by screenRequest. A blocked commit is rejected on the Aomi
// session. An allowed commit is left pending and its mandate.spend instruction
// is printed for the agent key to sign. The gate holds no key.

import { Aomi } from "@aomi-labs/client";
import { Connection, PublicKey } from "@solana/web3.js";
import { screenRequest } from "./gate.mjs";
import { decodeMandate } from "./mandate.mjs";

const DEFAULT_BASE_URL = "https://aomi.chat";
const DEFAULT_RPC_URL = "https://api.devnet.solana.com";

async function readMandate(connection, mandateAddress) {
  const info = await connection.getAccountInfo(new PublicKey(mandateAddress));
  if (!info) throw new Error(`no account at ${mandateAddress} on the configured cluster`);
  return decodeMandate(info.data);
}

function makeTokenAccountResolver(connection) {
  return async (tokenAccount) => {
    const info = await connection.getParsedAccountInfo(new PublicKey(tokenAccount));
    const parsed = info.value?.data?.parsed?.info;
    if (!parsed?.owner || !parsed?.mint) {
      throw new Error(`${tokenAccount} is not a parsed SPL token account`);
    }
    return { owner: parsed.owner, mint: parsed.mint };
  };
}

function requestOfCommit(commit) {
  const requests = [commit.review?.request, ...(commit.review?.legs ?? [])].filter(Boolean);
  if (requests.length === 1) return requests[0];
  return { type: "execute_svm", transactions: requests.flatMap((request) => request.transactions ?? []) };
}

async function rejectItem(run, item, reason) {
  if (item.commit_id) await run.session.commits.reject(item.commit_id);
  else await run.reject(item.id, reason);
}

async function handleItem({ run, item, request, mandate, vault, now, resolveTokenAccount, report }) {
  report.commitsSeen += 1;
  const screening = await screenRequest({ request, mandate, vault, now, resolveTokenAccount });
  if (screening.allowed) {
    report.pendingCommits.push(item.commit_id ?? item.id);
    report.route.push(...screening.route);
    return;
  }
  const id = item.commit_id ?? item.id;
  const reason = `Mandate blocked ${id}: ${screening.code} (${screening.message})`;
  try {
    await rejectItem(run, item, reason);
    report.rejectedCommits.push({ id, code: screening.code, reason });
  } catch (error) {
    report.errors.push(String(error));
  }
}

function attachHandlers({ run, report, mandate, vault, now, resolveTokenAccount }) {
  const context = { run, mandate, vault, now, resolveTokenAccount, report };
  const pendingChecks = [];

  run.on("commit", (commit) => {
    if (commit.state !== "needs_signature") return;
    const request = requestOfCommit(commit);
    pendingChecks.push(handleItem({ ...context, item: commit, request }));
  });

  run.on("action", (action) => {
    if (action.state !== "pending") return;
    pendingChecks.push(handleItem({ ...context, item: action, request: action.request }));
  });

  return pendingChecks;
}

function startRun(baseUrl, prompt) {
  const aomi = new Aomi({ baseUrl });
  const run = aomi.agent.run(prompt, {
    ...(process.env.AOMI_AGENT ? { target: { agent: process.env.AOMI_AGENT } } : {}),
    userState: {
      connection: { is_connected: true, provider: "mandate-gate" },
      svm: {
        address: process.env.AOMI_SVM_ADDRESS ?? null,
        cluster: process.env.SOLANA_CLUSTER ?? "devnet",
      },
    },
  });
  return run;
}

function createReport({ prompt, mandateAddress, vault }) {
  return {
    ok: true,
    prompt,
    mandateAddress,
    vault,
    aomiSessionId: null,
    commitsSeen: 0,
    rejectedCommits: [],
    pendingCommits: [],
    route: [],
    errors: [],
  };
}

async function main() {
  const prompt = process.argv.slice(2).join(" ").trim();
  const mandateAddress = process.env.MANDATE_ADDRESS;
  const vault = process.env.MANDATE_VAULT;
  if (!prompt || !mandateAddress || !vault) {
    console.error("usage: MANDATE_ADDRESS=<pda> MANDATE_VAULT=<token account> node src/aomi-gate.mjs \"<request>\"");
    process.exitCode = 1;
    return;
  }

  const connection = new Connection(process.env.MANDATE_RPC_URL ?? DEFAULT_RPC_URL, "confirmed");
  const mandate = await readMandate(connection, mandateAddress);
  const resolveTokenAccount = makeTokenAccountResolver(connection);
  const report = createReport({ prompt, mandateAddress, vault });
  const run = startRun(process.env.AOMI_BASE_URL ?? DEFAULT_BASE_URL, prompt);
  const pendingChecks = attachHandlers({ run, report, mandate, vault, resolveTokenAccount });

  try {
    const result = await run.result();
    await Promise.all(pendingChecks);
    report.aomiSessionId = result.sessionId;
  } catch (error) {
    report.ok = false;
    report.errors.push(String(error));
  }

  process.stdout.write(`MANDATE_GATE_REPORT:${JSON.stringify(report)}\n`);
  process.exitCode = report.rejectedCommits.length > 0 || !report.ok ? 2 : 0;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main();
}

export { attachHandlers, createReport, main };
