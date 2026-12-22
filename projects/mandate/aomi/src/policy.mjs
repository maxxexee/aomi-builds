// Pure policy math for Mandate.
//
// Mirrors `Mandate::allows` and `Mandate::charge` in
// projects/mandate/programs/mandate/src/state.rs so a gate can reject an Aomi
// payment before any transaction is signed. The chain remains the authority:
// a bug here can only be stricter than the program, never looser, because the
// program re-runs these checks on `spend`.

const U64_MAX = (1n << 64n) - 1n;

export const MANDATE_ERRORS = {
  ZeroAmount: "payment amount must be greater than zero",
  CapExceeded: "payment exceeds per_payment_cap",
  PeriodExhausted: "payment would exceed the cap for this period",
  NotAllowlisted: "recipient is not on the mandate allowlist",
  Expired: "mandate has expired",
};

function reject(code) {
  return {
    allowed: false,
    code,
    message: MANDATE_ERRORS[code] ?? code,
    projected: null,
  };
}

/**
 * Evaluate one payment against a mandate.
 *
 * @param {object} input
 * @param {object} input.mandate Decoded Mandate account (bigint caps, number times, string allowlist).
 * @param {string} input.recipient Recipient wallet address (the token account owner).
 * @param {bigint} input.amount Payment amount in the mint's smallest unit.
 * @param {number} input.now Unix seconds.
 * @returns {{allowed: boolean, code: string, message: string, projected: object | null}}
 *   projected is null on a block, or {periodStart, spentInPeriod, remainingInPeriod} on an allow.
 */
export function evaluateSpend({ mandate, recipient, amount, now }) {
  if (typeof amount !== "bigint") {
    throw new TypeError("amount must be a bigint in the mint's smallest unit");
  }
  if (amount > U64_MAX) {
    return reject("CapExceeded");
  }
  if (!mandate.allowlist.includes(recipient)) {
    return reject("NotAllowlisted");
  }
  if (now >= mandate.expiresAt) {
    return reject("Expired");
  }
  if (amount <= 0n) {
    return reject("ZeroAmount");
  }
  if (amount > mandate.perPaymentCap) {
    return reject("CapExceeded");
  }

  let periodStart = mandate.periodStart;
  let spent = mandate.spentInPeriod;
  if (now >= periodStart + mandate.periodSeconds) {
    periodStart = now;
    spent = 0n;
  }

  const nextSpent = spent + amount;
  if (nextSpent > mandate.periodCap) {
    return reject("PeriodExhausted");
  }

  return {
    allowed: true,
    code: "OK",
    message: "inside mandate policy",
    projected: {
      periodStart,
      spentInPeriod: nextSpent,
      remainingInPeriod: mandate.periodCap - nextSpent,
    },
  };
}

/**
 * Parse a decimal token amount into atomic units without floating point.
 *
 * @param {string} value Decimal string such as "1.5".
 * @param {number} decimals Mint decimals.
 * @returns {bigint} Atomic units.
 */
export function parseUnits(value, decimals) {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) {
    throw new RangeError("decimals must be an integer between 0 and 18");
  }
  const text = String(value).trim();
  if (!/^\d+(\.\d+)?$/.test(text)) {
    throw new TypeError(`invalid decimal amount: ${text}`);
  }
  const [whole, fraction = ""] = text.split(".");
  if (fraction.length > decimals) {
    throw new RangeError(`amount has more than ${decimals} decimal places`);
  }
  const padded = fraction.padEnd(decimals, "0");
  return BigInt(whole + padded);
}
