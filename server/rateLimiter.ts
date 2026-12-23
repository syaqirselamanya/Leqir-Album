import type { NextFunction, Request, Response } from 'express';

interface RateBucket {
  timestamps: number[];
}

/**
 * Sliding-window per-key rate limiter for sensitive commercial, payment, webhook, and AI endpoints.
 */
export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
  keyGenerator?: (req: Request) => string;
}) {
  const buckets = new Map<string, RateBucket>();
  const { windowMs, maxRequests, keyPrefix, keyGenerator } = options;

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const rawKey =
      keyGenerator?.(req) || req.authUser?.uid || req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${keyPrefix}:${rawKey}`;

    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { timestamps: [] };
      buckets.set(key, bucket);
    }

    const cutoff = now - windowMs;
    bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

    if (bucket.timestamps.length >= maxRequests) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((bucket.timestamps[0] + windowMs - now) / 1000)
      );
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        error: `Too many requests. Please wait ${retryAfterSec} seconds and try again.`,
      });
      return;
    }

    bucket.timestamps.push(now);

    // Opportunistic cleanup so memory remains bounded
    if (buckets.size > 2000) {
      for (const [k, b] of buckets.entries()) {
        if (b.timestamps.length === 0 || b.timestamps[b.timestamps.length - 1] <= cutoff) {
          buckets.delete(k);
        }
      }
    }

    next();
  };
}
