#!/usr/bin/env node

// MCP server for the Glasswing Cardano vault.
//
// Any MCP-capable agent can read the vault, preflight a payment against the
// vault caps, list payments, and pay the allowlisted merchant. Set
// GLASSWING_API_URL to point at a local control server or a deployment.

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { createGlasswingClient } from "./glasswing-client.mjs";
import { createGlasswingTools } from "./tools.mjs";

const server = new McpServer({ name: "glasswing-aomi-bridge", version: "0.1.0" });
const client = createGlasswingClient();
const tools = createGlasswingTools({ client });

function toResult(value) {
  return { content: [{ type: "text", text: JSON.stringify(value, null, 2) }] };
}

async function safely(work) {
  try {
    return toResult(await work());
  } catch (error) {
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: JSON.stringify({ error: String(error?.message ?? error), code: error?.code ?? null }),
        },
      ],
    };
  }
}

server.tool(
  tools.vault_status.name,
  tools.vault_status.description,
  { vault: z.string().min(1).describe("Cardano vault address") },
  (args) => safely(() => tools.vault_status.run(args)),
);

server.tool(
  tools.check_payment.name,
  tools.check_payment.description,
  {
    vault: z.string().min(1).describe("Cardano vault address"),
    amountUsdm: z.union([z.string(), z.number()]).describe("Payment amount in USDM, for example 1.5"),
    payTo: z.string().min(1).describe("Recipient address to check against the allowlist"),
  },
  (args) => safely(() => tools.check_payment.run(args)),
);

server.tool(
  tools.list_payments.name,
  tools.list_payments.description,
  {
    vault: z.string().min(1).describe("Cardano vault address"),
    limit: z.number().int().min(1).max(50).optional().describe("Maximum rows to return, default 10"),
  },
  (args) => safely(() => tools.list_payments.run(args)),
);

server.tool(tools.pay_demo.name, tools.pay_demo.description, {}, () => safely(() => tools.pay_demo.run({})));

const transport = new StdioServerTransport();
await server.connect(transport);
