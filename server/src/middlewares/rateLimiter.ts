import { Request, Response, NextFunction } from "express";

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, RateLimitBucket>();

function pruneExpired(now: number): void {
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}

function formatRetryAfter(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes <= 0) return `${seconds} second${seconds === 1 ? "" : "s"}`;
  if (seconds === 0) return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  return `${minutes} minute${minutes === 1 ? "" : "s"} ${seconds} second${seconds === 1 ? "" : "s"}`;
}

function createLimiter(windowMs: number, max: number, keyFor: (req: Request) => string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();

    if (buckets.size > 10000) pruneExpired(now);

    const key = `${req.ip}:${keyFor(req)}`;
    const bucket = buckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }

    bucket.count += 1;
    if (bucket.count > max) {
      const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.set("Retry-After", String(retryAfterSec));
      res.status(429).json({
        error: `Too many requests. Try again in ${formatRetryAfter(retryAfterSec)}.`,
      });
      return;
    }

    next();
  };
}

export const otpSendLimiter = createLimiter(15 * 60 * 1000, 5, req => `send:${req.body?.username ?? ""}`);

export const otpVerifyLimiter = createLimiter(5 * 60 * 1000, 5, req => `verify:${req.body?.loginSessionToken ?? ""}`);

export const passwordResetSendLimiter = createLimiter(15 * 60 * 1000, 3, req => `reset-send:${req.body?.username ?? ""}`);

export const passwordResetVerifyLimiter = createLimiter(10 * 60 * 1000, 5, req => `reset-verify:${req.body?.resetSessionToken ?? ""}`);
