// Demo for the Glasswing Aomi bridge.
//
// Default: offline fixtures that show the vault cap checks.
// --live: read the vault from GLASSWING_API_URL (read-only). A failed read is
// reported as SKIPPED, never as a pass.

import { createGlasswingClient } from "./src/glasswing-client.mjs";
import { createGlasswingTools } from "./src/tools.mjs";
import { MERCHANT, OTHER, VAULT, fixtureVault } from "./test/support/fixture.mjs";

const live = process.argv.includes("--live");

if (live) {
  const baseUrl = process.env.GLASSWING_API_URL ?? "http://127.0.0.1:8080";
  const client = createGlasswingClient({ baseUrl });
  const tools = createGlasswingTools({ client });
  console.log(`Glasswing x Aomi bridge demo (live read from ${baseUrl})`);
  try {
    const status = await tools.vault_status.run({ vault: VAULT });
    console.log(`vault ${status.address}`);
    console.log(`status=${status.status} balance=${status.balance.usdm} USDM remainingToday=${status.spend?.remainingUsdm}`);
    console.log(`caps: per payment ${status.policy.perPaymentUsdm} USDM, window ${status.policy.windowHours}h`);
    const check = await tools.check_payment.run({ vault: VAULT, amountUsdm: "1.5", payTo: MERCHANT });
    console.log(`check 1.5 USDM to merchant: ${check.verdict.allowed ? "ALLOW" : `BLOCK ${check.verdict.code}`}`);
  } catch (error) {
    console.log(`SKIPPED: ${String(error?.message ?? error)}`);
  }
} else {
  const vault = fixtureVault();
  const tools = createGlasswingTools({
    client: {
      getVault: async () => vault,
      listPayments: async () => ({ payments: [] }),
      payDemo: async () => {
        throw new Error("demo pay is disabled offline");
      },
    },
  });

  console.log("Glasswing x Aomi bridge demo (offline)");
  console.log(
    `vault policy: per payment ${vault.policy.perPaymentUsdm} USDM, ` +
      `remaining today ${vault.spend.remainingUsdm} USDM, balance ${vault.balance.usdm} USDM`,
  );
  console.log("");

  const cases = [
    { name: "inside policy", amountUsdm: "1.5", payTo: MERCHANT },
    { name: "above per-payment cap", amountUsdm: "2.5", payTo: MERCHANT },
    { name: "unlisted payee", amountUsdm: "1", payTo: OTHER },
  ];
  const reports = [];
  for (const item of cases) {
    const result = await tools.check_payment.run({ vault: VAULT, ...item });
    reports.push({ name: item.name, ...result.verdict });
    const verdict = result.verdict.allowed
      ? `ALLOW  remainingAfter=${result.verdict.remainingAfterUsdm} USDM`
      : `BLOCK  ${result.verdict.code}`;
    console.log(`[${item.name}] ${verdict}`);
  }
  console.log("");
  console.log(`GLASSWING_REPORT:${JSON.stringify({ vault: VAULT, cases: reports })}`);
}

