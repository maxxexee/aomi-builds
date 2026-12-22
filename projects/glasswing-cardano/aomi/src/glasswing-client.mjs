// HTTP client for the Glasswing Cardano control API.
//
// Routes come from off-chain/src/app/vault.ts and off-chain/src/app/create.ts.

const DEFAULT_API_URL = "http://127.0.0.1:8080";

function parseBody(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * Create a Glasswing API client.
 *
 * @param {object} [options]
 * @param {string} [options.baseUrl] API origin. Defaults to GLASSWING_API_URL or http://127.0.0.1:8080.
 * @param {Function} [options.fetchImpl] Fetch implementation for tests.
 */
export function createGlasswingClient({
  baseUrl = process.env.GLASSWING_API_URL ?? DEFAULT_API_URL,
  fetchImpl = fetch,
} = {}) {
  const origin = baseUrl.replace(/\/+$/, "");

  async function request(path, options = {}) {
    const response = await fetchImpl(`${origin}${path}`, options);
    const body = parseBody(await response.text());
    if (!response.ok) {
      const code = body?.error?.code ?? body?.code ?? "http_error";
      const message = body?.error?.message ?? body?.error ?? body?.message ?? `HTTP ${response.status}`;
      const error = new Error(`${code}: ${message}`);
      error.status = response.status;
      error.code = code;
      throw error;
    }
    return body;
  }

  const jsonPost = (body) => ({
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify(body),
  });

  return {
    baseUrl: origin,
    getVault: (address) => request(`/api/vaults/${encodeURIComponent(address)}`),
    listPayments: (address, limit = 10) =>
      request(`/api/vaults/${encodeURIComponent(address)}/payments?limit=${encodeURIComponent(limit)}`),
    payDemo: () => request("/api/demo/pay", jsonPost({})),
    requestSpend: (address, requirement) =>
      request(`/api/vaults/${encodeURIComponent(address)}/spend`, jsonPost({ requirement })),
  };
}
