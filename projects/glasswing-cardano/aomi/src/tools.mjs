// Tool definitions shared by the MCP server, tests, and the demo.

import { evaluatePayment } from "./policy.mjs";

function summarizeVault(view) {
  return {
    address: view.address,
    network: view.network,
    status: view.status,
    balance: view.balance,
    policy: view.policy,
    spend: view.spend,
    capabilities: view.capabilities,
  };
}

/**
 * Build the Glasswing tool set around a client.
 *
 * @param {{client: object}} input Glasswing API client.
 */
export function createGlasswingTools({ client }) {
  return {
    vault_status: {
      name: "glasswing_vault_status",
      description:
        "Read a Glasswing Cardano vault: status, balance, per-payment cap, daily cap, allowlist, and the current spend window.",
      run: async ({ vault }) => {
        const view = await client.getVault(vault);
        return summarizeVault(view);
      },
    },
    check_payment: {
      name: "glasswing_check_payment",
      description:
        "Preflight a proposed payment against the Glasswing vault policy before any transaction is built. " +
        "Returns allowed or the same error code the API would return.",
      run: async ({ vault, amountUsdm, payTo }) => {
        const view = await client.getVault(vault);
        const verdict = evaluatePayment({ vault: view, amountUsdm, payTo });
        return {
          vault,
          payment: { amountUsdm: String(amountUsdm), payTo },
          verdict,
        };
      },
    },
    list_payments: {
      name: "glasswing_list_payments",
      description: "List recent settled payments from a Glasswing vault.",
      run: async ({ vault, limit = 10 }) => {
        const body = await client.listPayments(vault, limit);
        return { vault, payments: body?.payments ?? [] };
      },
    },
    pay_demo: {
      name: "glasswing_pay_demo",
      description:
        "Pay the judge vault's allowlisted merchant through the Glasswing demo endpoint. " +
        "The server signs with its demo agent key; the vault policy caps the amount. " +
        "Disabled when the deployment has no demo key.",
      run: async () => client.payDemo(),
    },
  };
}
