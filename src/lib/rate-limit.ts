type Bucket = {
  timestamps: number[];
  expiresAt: number;
};

const globalForRateLimit = globalThis as unknown as {
  __washcoreRateLimit?: Map<string, Bucket>;
  __washcoreRateLimitLastPrune?: number;
};

function getStore(): Map<string, Bucket> {
  if (!globalForRateLimit.__washcoreRateLimit) {
    globalForRateLimit.__washcoreRateLimit = new Map();
  }
  return globalForRateLimit.__washcoreRateLimit;
}

function pruneExpired(now: number) {
  const store = getStore();
  const lastPrune = globalForRateLimit.__washcoreRateLimitLastPrune ?? 0;
  if (now - lastPrune < 60_000 && store.size < 2000) return;
  globalForRateLimit.__washcoreRateLimitLastPrune = now;
  for (const [key, bucket] of store.entries()) {
    if (bucket.expiresAt <= now) {
      store.delete(key);
    }
  }
}

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
};

export function checkRateLimit(
  key: string,
  opts: { limit: number; windowMs: number },
  now = Date.now(),
): RateLimitResult {
  pruneExpired(now);
  const store = getStore();
  const cutoff = now - opts.windowMs;
  const bucket = store.get(key);
  const recent = bucket ? bucket.timestamps.filter((t) => t > cutoff) : [];

  if (recent.length >= opts.limit) {
    const oldest = recent[0] ?? now;
    const retryAfterSec = Math.max(
      1,
      Math.ceil((oldest + opts.windowMs - now) / 1000),
    );
    return { allowed: false, remaining: 0, retryAfterSec };
  }

  return {
    allowed: true,
    remaining: Math.max(0, opts.limit - recent.length),
    retryAfterSec: 0,
  };
}

export function consumeRateLimit(
  key: string,
  opts: { limit: number; windowMs: number },
  now = Date.now(),
): RateLimitResult {
  pruneExpired(now);
  const store = getStore();
  const cutoff = now - opts.windowMs;
  const bucket = store.get(key);
  const recent = bucket ? bucket.timestamps.filter((t) => t > cutoff) : [];

  if (recent.length >= opts.limit) {
    const oldest = recent[0] ?? now;
    const retryAfterSec = Math.max(
      1,
      Math.ceil((oldest + opts.windowMs - now) / 1000),
    );
    store.set(key, {
      timestamps: recent,
      expiresAt: oldest + opts.windowMs,
    });
    return { allowed: false, remaining: 0, retryAfterSec };
  }

  recent.push(now);
  store.set(key, {
    timestamps: recent,
    expiresAt: now + opts.windowMs,
  });

  return {
    allowed: true,
    remaining: Math.max(0, opts.limit - recent.length),
    retryAfterSec: 0,
  };
}

export function resetRateLimit(key: string) {
  getStore().delete(key);
}

export function formatRetryDelay(retryAfterSec: number): string {
  if (retryAfterSec < 60) {
    return `${retryAfterSec} сек.`;
  }
  const mins = Math.ceil(retryAfterSec / 60);
  return `${mins} мин.`;
}
