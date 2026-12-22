// Offline demo of the Mandate Aomi gate.
//
// Builds a fixture mandate (2 USDC per payment, 5 USDC per day, merchant on the
// allowlist) and screens synthetic Aomi execute_svm requests. No network, no key.

import { screenRequest } from "./src/gate.mjs";
import {
  NOW,
  executeSvmRequest,
  fixtureMandate,
  keys,
  splTransferIx,
  tokenAccountResolver,
} from "./test/support/fixture.mjs";

const mandate = fixtureMandate();

const cases = [
  {
    name: "inside policy",
    transfer: { amount: 1_500_000n, destination: keys.merchantToken, recipient: "merchant" },
  },
  {
    name: "above per-payment cap",
    transfer: { amount: 2_500_000n, destination: keys.merchantToken, recipient: "merchant" },
  },
  {
    name: "unlisted recipient",
    transfer: { amount: 1_000_000n, destination: keys.unlistedToken, recipient: "unlisted" },
  },
];

console.log("Mandate x Aomi gate demo (offline)");
console.log(
  `policy: per payment 2 USDC, per day 5 USDC, allowlist [merchant, other], expires at ${mandate.expiresAt}`,
);
console.log("");

const reports = [];
for (const item of cases) {
  const request = executeSvmRequest([
    splTransferIx({
      source: keys.vault,
      destination: item.transfer.destination,
      authority: keys.agent,
      amount: item.transfer.amount,
    }),
  ]);
  const report = await screenRequest({
    request,
    mandate,
    vault: keys.vault,
    now: NOW,
    resolveTokenAccount: tokenAccountResolver(),
  });
  reports.push({ name: item.name, ...report });
  const verdict = report.allowed ? "ALLOW" : `BLOCK  ${report.code}`;
  const route = report.allowed ? `  route=mandate.spend (${report.route.length} instruction)` : "";
  console.log(`[${item.name}] ${verdict}${route}`);
  if (!report.allowed) console.log(`  reason: ${report.message}`);
}
console.log("");
console.log(`MANDATE_GATE_REPORT:${JSON.stringify({ cases: reports })}`);
