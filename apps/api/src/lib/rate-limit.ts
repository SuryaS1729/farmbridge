import type { MiddlewareHandler } from "hono";

type Bucket = {
  timestamps: number[];
};

const buckets = new Map<string, Bucket>();

export type RateLimitOptions = {
  /** Logical namespace so different routes don't share counters. */
  keyPrefix: string;
  /** Maximum number of requests allowed inside the window. */
  maxRequests: number;
  /** Window duration in milliseconds. */
  windowMs: number;
};

/**
 * Checks whether a key is within the sliding-window rate limit.
 * Exported directly for unit testing.
 */
export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
  now = Date.now(),
): { allowed: true; remaining: number } | { allowed: false; retryAfterSeconds: number } {
  const cutoff = now - windowMs;
  const bucket = buckets.get(key) ?? { timestamps: [] };
  const active = bucket.timestamps.filter((ts) => ts > cutoff);

  if (active.length >= maxRequests) {
    bucket.timestamps = active;
    buckets.set(key, bucket);
    const oldest = active[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    return { allowed: false, retryAfterSeconds };
  }

  active.push(now);
  bucket.timestamps = active;
  buckets.set(key, bucket);

  // Prevent unbounded growth in long-lived isolates.
  if (buckets.size > 2_000) {
    for (const [k, b] of buckets) {
      if (b.timestamps.length === 0 || b.timestamps[b.timestamps.length - 1] <= cutoff) {
        buckets.delete(k);
      }
    }
  }

  return { allowed: true, remaining: maxRequests - active.length };
}

/** Clears in-memory buckets (used in tests). */
export function resetRateLimits() {
  buckets.clear();
}

/**
 * Per-isolate sliding-window rate limiter for sensitive endpoints (e.g., bank reveals,
 * admin claim). Pair with Cloudflare Edge Rate Limiting rules in production for
 * cross-isolate enforcement.
 */
export function rateLimit(options: RateLimitOptions): MiddlewareHandler {
  return async (c, next) => {
    const clientIp =
      c.req.header("cf-connecting-ip") ??
      c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ??
      "local";
    const key = `${options.keyPrefix}:${clientIp}`;
    const result = checkRateLimit(key, options.maxRequests, options.windowMs);

    if (!result.allowed) {
      c.header("Retry-After", String(result.retryAfterSeconds));
      return c.json(
        { error: "Too many requests. Please wait a moment and try again." },
        429,
      );
    }

    await next();
  };
}
