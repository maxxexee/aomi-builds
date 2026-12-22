// Pure preflight for a Glasswing vault payment.
//
// Mirrors the checks in off-chain/src/app/vault.ts handleSpend: vault active,
// payee on the allowlist, per-payment cap, remaining daily cap, balance. The
// Cardano script is the authority; this copy only rejects early with the same
// error codes the API returns.

const MICRO = 1_000_000n;

export const GLASSWING_ERRORS = {
  vault_frozen: "The vault is closed or not active",
  vault_unavailable: "The vault has no readable policy",
  merchant_not_allowed: "The payee is not on the vault allowlist",
  per_payment_cap: "The payment exceeds the per payment cap",
  daily_cap: "The payment exceeds what remains in this window",
  insufficient_balance: "The vault does not hold enough for this payment",
};

/**
 * Parse a USDM decimal string ("2.000000") into micro units.
 *
 * @param {string|number} value USDM amount.
 * @returns {bigint} Amount in 1e-6 USDM.
 */
export function toMicro(value) {
  const text = String(value ?? "").trim();
  if (!/^\d+(\.\d{1,6})?$/.test(text)) {
    throw new TypeError(`invalid USDM amount: ${text}`);
  }
  const [whole, fraction = ""] = text.split(".");
  return BigInt(whole) * MICRO + BigInt(fraction.padEnd(6, "0"));
}

function reject(code) {
  return { allowed: false, code, message: GLASSWING_ERRORS[code] ?? code };
}

/**
 * Evaluate a proposed payment against a Glasswing vault view.
 *
 * @param {object} input
 * @param {object} input.vault VaultView from GET /api/vaults/:address.
 * @param {string|number} input.amountUsdm Payment amount in USDM.
 * @param {string} input.payTo Recipient address.
 * @returns {{allowed: boolean, code: string, message: string, remainingAfterUsdm?: string}}
 */
export function evaluatePayment({ vault, amountUsdm, payTo }) {
  if (!vault || vault.status !== "active") {
    return reject("vault_frozen");
  }
  const policy = vault.policy;
  if (!policy) {
    return reject("vault_unavailable");
  }
  const allowlist = Array.isArray(policy.allowlist) ? policy.allowlist.map((entry) => entry.address) : [];
  if (!allowlist.includes(payTo)) {
    return reject("merchant_not_allowed");
  }

  const amount = toMicro(amountUsdm);
  if (amount <= 0n) {
    return reject("per_payment_cap");
  }
  if (amount > toMicro(policy.perPaymentUsdm)) {
    return reject("per_payment_cap");
  }

  const remaining = toMicro(vault.spend?.remainingUsdm ?? "0");
  if (amount > remaining) {
    return reject("daily_cap");
  }

  const balance = toMicro(vault.balance?.usdm ?? "0");
  if (amount > balance) {
    return reject("insufficient_balance");
  }

  const remainingAfter = remaining - amount;
  return {
    allowed: true,
    code: "OK",
    message: "inside the vault policy",
    remainingAfterUsdm: formatMicro(remainingAfter),
  };
}

export function formatMicro(value) {
  const whole = value / MICRO;
  const fraction = (value % MICRO).toString().padStart(6, "0");
  return `${whole}.${fraction}`;
}
