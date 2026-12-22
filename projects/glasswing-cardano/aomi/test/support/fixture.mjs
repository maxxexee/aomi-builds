// Shared fixtures for the Glasswing Aomi bridge tests.

export const VAULT =
  "addr_test1wpsufp9njz5666unfgsez6k0h28aadatpsk3kut7z9epzjc2f80ja";
export const MERCHANT =
  "addr_test1qqcm3ut4d7gsep9c7q4ufcfgjnpp9uf86g4nkfmrjas6j6486skvlpv7vhjkd3ds8jfshtpvrpldzdzauve3rf8650zqp29uwk";
export const OTHER =
  "addr_test1qpvw3l8qjkx5sq5pa3kr07jxe4mtk56h9w94ala2x82rsnmhxrdw0nhhhdawxjnwdva9jpt4a62awtpmmgvhweremk3stj734a";

export function fixtureVault(overrides = {}) {
  return {
    address: VAULT,
    network: "preprod",
    status: "active",
    nftUnit: "61c484b390a9ad6b934a21916acfba8fdeb7ab0c2d1b717e1172114b000de140",
    explorerUrl: null,
    admin: { keyHash: "abc" },
    agent: { keyHash: "def" },
    policy: {
      perPaymentUsdm: "2.000000",
      dailyUsdm: "10.000000",
      windowHours: 24,
      allowlist: [{ name: "Merchant", address: MERCHANT }],
      settlementFee: null,
    },
    balance: { usdm: "14.000000", ada: "25.500000" },
    spend: {
      windowStart: "2026-12-12T00:00:00.000Z",
      windowEnd: "2026-12-13T00:00:00.000Z",
      spentUsdm: "1.500000",
      remainingUsdm: "8.500000",
      accruedFeeUsdm: null,
      sweepAtUsdm: null,
    },
    capabilities: { spend: true, revoke: false, configure: false },
    ...overrides,
  };
}

export function fakeResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
  };
}
