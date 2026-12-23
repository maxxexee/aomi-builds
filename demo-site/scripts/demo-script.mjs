export const VOICE_DEFAULTS = {
  voiceId: "JBFqnCBsd6RMkjVDRZzb",
  modelId: "eleven_multilingual_v2",
};

export const CHAT_PROMPT = "Pay 1.5 USDC to the merchant. Is it allowed?";

export const SCENES = [
  {
    id: "idea",
    step: "Step 1 of 4",
    caption: "Aomi builds the payment. Mandate decides if it can leave the vault.",
    narration:
      "Aomi turns a plain request into a Solana payment. " +
      "Mandate decides if the payment can leave the vault.",
    minHoldMs: 5500,
  },
  {
    id: "allowed",
    step: "Step 2 of 4",
    caption:
      "The gate checks allowlist, per-payment cap, daily cap, and expiry " +
      "before any signature.",
    narration:
      "Before anything is signed, Mandate checks the recipient, the amount, " +
      "the daily cap, and the expiry. The merchant is allowlisted. " +
      "One and a half USDC fits under the two USDC cap. Allowed. " +
      "The payment routes through mandate spend.",
    minHoldMs: 5000,
  },
  {
    id: "blocked",
    step: "Step 3 of 4",
    caption:
      "Over the cap, unlisted recipient, or past the daily cap: " +
      "blocked before signature.",
    narration:
      "Over the per-payment cap? Blocked. Unlisted recipient? Blocked. " +
      "Past the daily cap? Blocked. Every block lands before any signature.",
    minHoldMs: 5000,
  },
  {
    id: "agent",
    step: "Step 4 of 4",
    caption: "The live Aomi agent runs the Mandate package and returns the verdict.",
    narration:
      "Now the live Aomi agent. Ask it the same question. " +
      "It activates the Mandate package, applies the same rules, " +
      "and returns the verdict. Aomi builds the payment. " +
      "Mandate decides if it can leave the vault.",
    minHoldMs: 4500,
  },
];
