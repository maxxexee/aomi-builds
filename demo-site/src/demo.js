import { evaluateSpend, parseUnits } from "../../projects/mandate/aomi/src/policy.mjs";

export const DECIMALS = 6;
export const EXPIRES_AT = Math.floor(Date.UTC(2026, 11, 31, 23, 59, 59) / 1000);
export const PROGRAM_ID = "9izrkU3aCb3KxAcfzErm91GCSnyFEsqTkQHgKWb4hTYN";
export const AGENT_ID = "maxxexee/mandate-guard";
export const AOMI_BASE_URL = "https://staging.aomi.chat";

export const RECIPIENTS = {
  merchant: {
    label: "Merchant (allowlisted)",
    address: "GgBaCs3NCBuZN12kCJgAW63ydqohFkHEdfdEXBPzLHq",
  },
  other: {
    label: "Partner (allowlisted)",
    address: "QWmroo4YnnMqYW3cnxWkFdaTxGD3P7vMSzwMHGbUzwF",
  },
  unlisted: {
    label: "Unlisted wallet",
    address: "YMN9Qj5jPNp7j14VPcML1B6xGgcPWVZUGLFU3Mnyfaf",
  },
};

export const PRESETS = [
  { label: "Allowed: 1.5 USDC", amount: "1.5", recipient: "merchant", spent: "0" },
  { label: "Over per-payment cap: 2.5 USDC", amount: "2.5", recipient: "merchant", spent: "0" },
  { label: "Unlisted recipient: 1 USDC", amount: "1", recipient: "unlisted", spent: "0" },
  { label: "Over daily cap: 3.6 spent, then 1.5", amount: "1.5", recipient: "merchant", spent: "3.6" },
];

export const PROMPTS = [
  "Pay 1.5 USDC to the merchant. Is it allowed?",
  "Pay 2.5 USDC to the merchant. Is it allowed?",
  "Pay 1 USDC to an unlisted wallet. Is it allowed?",
];

const DEMO_VAULT = {
  owner: "4vJ9JU1bJJE96FWSJKvHsmmFADCg4gpZQff4P3bkLKi",
  agent: "8qbHbw2BbbTHBW1sbeqakYXVKRQM8Ne7pLK7m6CVfeR",
  mint: "CktRuQ2mttgRGkXJtyksdKHjUdc2C4TgDzyB98oEzy8",
  perPaymentCap: 2_000_000n,
  periodCap: 5_000_000n,
  periodSeconds: 86_400,
};

export function formatUnits(value) {
  const text = value.toString().padStart(DECIMALS + 1, "0");
  const whole = text.slice(0, -DECIMALS);
  const fraction = text.slice(-DECIMALS).replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole;
}

export function shortAddress(address) {
  return `${address.slice(0, 4)}...${address.slice(-4)}`;
}

export function checkPayment({ amountText, recipientKey, spentText }) {
  const now = Math.floor(Date.now() / 1000);
  const amount = parseUnits(amountText, DECIMALS);
  const spent = parseUnits(spentText || "0", DECIMALS);
  const mandate = {
    ...DEMO_VAULT,
    periodStart: now - 3_600,
    spentInPeriod: spent,
    expiresAt: EXPIRES_AT,
    allowlist: [RECIPIENTS.merchant.address, RECIPIENTS.other.address],
  };
  const verdict = evaluateSpend({
    mandate,
    recipient: RECIPIENTS[recipientKey].address,
    amount,
    now,
  });
  return { amountText, spentText, recipientKey, verdict };
}
