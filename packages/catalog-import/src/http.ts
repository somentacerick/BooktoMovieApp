const USER_AGENT = 'BookAdaptationImporter/0.1';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Starts at most `perSecond` requests a second, however many are waiting. */
export class RateLimiter {
  private next = 0;
  private gap: number;
  constructor(perSecond: number) {
    this.gap = 1000 / perSecond;
  }
  async wait(): Promise<void> {
    const now = Date.now();
    const at = Math.max(now, this.next);
    this.next = at + this.gap;
    if (at > now) await sleep(at - now);
  }
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, url: string, detail: string) {
    super(`HTTP ${status} from ${new URL(url).host}${new URL(url).pathname}: ${detail.slice(0, 300)}`);
    this.status = status;
  }
}

/** Fetches JSON, retrying on rate limits, server errors and dropped connections. */
export async function fetchJson(url: string, init: RequestInit, limiter: RateLimiter, attempts = 5): Promise<any> {
  for (let attempt = 1; ; attempt++) {
    await limiter.wait();
    let retryAfter = 0;
    try {
      const response = await fetch(url, {
        ...init,
        headers: { Accept: 'application/json', 'User-Agent': USER_AGENT, ...init.headers },
        signal: AbortSignal.timeout(90_000),
      });
      if (response.ok) return await response.json();
      const error = new HttpError(response.status, url, await response.text());
      if (response.status !== 429 && response.status < 500) throw error;
      if (attempt >= attempts) throw error;
      retryAfter = Number(response.headers.get('retry-after')) || 0;
    } catch (error) {
      if (error instanceof HttpError || attempt >= attempts) throw error;
    }
    await sleep(Math.max(retryAfter * 1000, 1000 * 2 ** attempt));
  }
}

/** Runs `work` over every item with at most `limit` in flight. */
export async function mapPool<T, R>(items: T[], limit: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await work(items[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
