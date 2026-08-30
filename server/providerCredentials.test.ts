import { describe, expect, it } from "vitest";

const requireSecret = (name: string) => {
  const value = process.env[name];
  expect(value, `${name} must be configured`).toBeTruthy();
  return value as string;
};

async function fetchWithRetry(url: string, attempts = 3): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await fetch(url, { signal: AbortSignal.timeout(20_000) });
    } catch (error) {
      lastError = error;
      if (attempt < attempts) await new Promise(resolve => setTimeout(resolve, attempt * 500));
    }
  }
  throw lastError;
}

describe("public provider credentials", () => {
  it("authenticates a lightweight Alpha Vantage request", async () => {
    const apiKey = requireSecret("ALPHA_VANTAGE_API_KEY");
    const response = await fetchWithRetry(
      `https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=IBM&apikey=${encodeURIComponent(apiKey)}`,
    );
    const payload = (await response.json()) as Record<string, unknown>;

    expect(response.ok).toBe(true);
    expect(payload["Error Message"]).toBeUndefined();
    if (payload.Information) expect(String(payload.Information).toLowerCase()).toMatch(/rate limit|premium/);
    else expect(payload["Global Quote"]).toBeDefined();
  }, 20_000);

  it("authenticates a lightweight ExchangeRate API request", async () => {
    const apiKey = requireSecret("EXCHANGERATE_API_KEY");
    const response = await fetchWithRetry(
      `https://v6.exchangerate-api.com/v6/${encodeURIComponent(apiKey)}/latest/USD`,
    );
    const payload = (await response.json()) as { result?: string };

    expect(response.ok).toBe(true);
    expect(payload.result).toBe("success");
  }, 20_000);

  it("authenticates a lightweight NewsAPI request", async () => {
    const apiKey = requireSecret("NEWS_API_KEY");
    const response = await fetchWithRetry(
      `https://newsapi.org/v2/top-headlines?category=business&language=en&pageSize=1&apiKey=${encodeURIComponent(apiKey)}`,
    );
    const payload = (await response.json()) as { status?: string };

    expect(response.ok).toBe(true);
    expect(payload.status).toBe("ok");
  }, 20_000);
});
