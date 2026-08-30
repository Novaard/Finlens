/**
 * Shared outbound HTTP helpers for FinLens data providers.
 *
 * Every free provider FinLens uses is reached through here so that timeout,
 * identification headers, and failure semantics stay consistent.
 */

/**
 * Several free providers reject requests that do not look like a browser.
 * Yahoo Finance in particular answers `429 Edge: Too Many Requests` to every
 * endpoint when no User-Agent is sent, which silently blanks the whole app.
 */
export const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/**
 * SEC requires a descriptive User-Agent carrying a contact address, and answers
 * 403 without one. See https://www.sec.gov/os/webmaster-faq#developers
 */
export const SEC_USER_AGENT = "FinLens Market Intelligence (contact: ideolatechnology@gmail.com)";

const DEFAULT_TIMEOUT_MS = 12_000;

type RequestOptions = {
  headers?: Record<string, string>;
  timeoutMs?: number;
};

async function request(url: string, accept: string, options: RequestOptions = {}): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      headers: {
        Accept: accept,
        "User-Agent": BROWSER_USER_AGENT,
        "Accept-Language": "en-US,en;q=0.9",
        ...options.headers,
      },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`Upstream request failed (${response.status}) for ${new URL(url).host}`);
    return response;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchJson<T>(url: string, options?: RequestOptions): Promise<T> {
  const response = await request(url, "application/json", options);
  return response.json() as Promise<T>;
}

export async function fetchText(url: string, options?: RequestOptions): Promise<string> {
  const response = await request(url, "application/xml, text/xml, text/plain, */*", options);
  return response.text();
}

/**
 * Runs `attempts` in order and returns the first that resolves.
 *
 * Used for provider chains where a keyless source is tried before a keyed one.
 * If every attempt rejects, the last error is rethrown so the caller still sees
 * a real reason rather than a generic failure.
 */
export async function firstSuccessful<T>(
  attempts: Array<{ label: string; run: () => Promise<T> }>,
): Promise<{ value: T; source: string }> {
  let lastError: unknown = new Error("No provider attempts were supplied");
  for (const attempt of attempts) {
    try {
      return { value: await attempt.run(), source: attempt.label };
    } catch (error) {
      lastError = error;
      console.warn(`[Providers] ${attempt.label} failed:`, error instanceof Error ? error.message : error);
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

/**
 * Resolves every promise, dropping rejections instead of failing the batch.
 *
 * FinLens dashboards aggregate many independent providers; one unavailable
 * source must degrade its own panel, never blank the whole page.
 */
export async function settledValues<T>(promises: Array<Promise<T>>): Promise<T[]> {
  const results = await Promise.allSettled(promises);
  return results.flatMap(result => (result.status === "fulfilled" ? [result.value] : []));
}
