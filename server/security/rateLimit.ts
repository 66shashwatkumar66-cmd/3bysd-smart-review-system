import { NextFunction, Request, Response } from 'express';

/**
 * Fixed-window rate limiter with a pluggable store.
 *
 * The default store is per-process memory, which is correct for a single
 * instance and a deliberate burst guard otherwise. A distributed deployment
 * can supply a Redis/Firestore-backed store implementing the same contract
 * without touching route code.
 */

export interface RateLimitStore {
  /** Increments the counter for key and returns the new count + reset time. */
  increment(key: string, windowMs: number): Promise<{ count: number; resetAt: number }>;
}

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  keyPrefix?: string;
  store?: RateLimitStore;
  /** Injectable clock for tests. */
  now?: () => number;
  onLimited?: (key: string, retryAfterSeconds: number) => void;
}

export interface RateLimiter {
  middleware: (req: Request, res: Response, next: NextFunction) => void;
  check: (key: string) => Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number }>;
}

export function createMemoryRateLimitStore(now: () => number = Date.now): RateLimitStore {
  const buckets = new Map<string, { count: number; resetAt: number }>();

  return {
    async increment(key, windowMs) {
      const currentTime = now();
      if (buckets.size > 10_000) {
        for (const [bucketKey, bucket] of buckets) {
          if (bucket.resetAt <= currentTime) buckets.delete(bucketKey);
        }
      }
      const existing = buckets.get(key);
      if (!existing || existing.resetAt <= currentTime) {
        const created = { count: 1, resetAt: currentTime + windowMs };
        buckets.set(key, created);
        return created;
      }
      existing.count += 1;
      return existing;
    },
  };
}

export function clientKey(req: Request): string {
  const forwarded = String(req.headers['x-forwarded-for'] || '')
    .split(',')[0]
    .trim();
  return forwarded || req.ip || req.socket.remoteAddress || 'unknown';
}

export function createRateLimiter(options: RateLimitOptions): RateLimiter {
  const store = options.store || createMemoryRateLimitStore(options.now);
  const now = options.now || Date.now;
  const prefix = options.keyPrefix || 'rl';

  async function check(rawKey: string) {
    const key = `${prefix}:${rawKey}`;
    const { count, resetAt } = await store.increment(key, options.windowMs);
    const allowed = count <= options.max;
    const retryAfterSeconds = allowed ? 0 : Math.max(1, Math.ceil((resetAt - now()) / 1000));
    if (!allowed) {
      options.onLimited?.(rawKey, retryAfterSeconds);
    }
    return {
      allowed,
      remaining: Math.max(0, options.max - count),
      retryAfterSeconds,
      resetAt,
    };
  }

  const middleware = (req: Request, res: Response, next: NextFunction) => {
    void check(clientKey(req))
      .then((result) => {
        res.setHeader('RateLimit-Limit', String(options.max));
        res.setHeader('RateLimit-Remaining', String(result.remaining));
        res.setHeader('RateLimit-Reset', String(Math.ceil(result.resetAt / 1000)));
        if (!result.allowed) {
          res.setHeader('Retry-After', String(result.retryAfterSeconds));
          return res.status(429).json({
            success: false,
            message: 'Too many requests. Please wait and try again.',
            errorCode: 'RATE_LIMITED',
          });
        }
        next();
      })
      .catch((err) => next(err));
  };

  return { middleware, check };
}
