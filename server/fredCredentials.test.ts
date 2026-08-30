import { describe, expect, it } from "vitest";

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

describe("FRED provider credential", () => {
  it("authenticates a minimal federal funds observations request", async () => {
    const apiKey = process.env.FRED_API_KEY;
    expect(apiKey, "FRED_API_KEY must be configured").toBeTruthy();
    const response = await fetchWithRetry(`https://api.stlouisfed.org/fred/series/observations?series_id=FEDFUNDS&api_key=${encodeURIComponent(apiKey as string)}&file_type=json&limit=1`);
    expect(response.status).toBe(200);
    const payload = await response.json() as { observations?: unknown[] };
    expect(Array.isArray(payload.observations)).toBe(true);
  }, 30_000);
});
