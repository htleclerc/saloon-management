/**
 * Rate limiting for the public booking API (no authentication).
 *
 * Sliding window kept in memory, per process. On a single Node server this is enough
 * to stop a script from flooding a salon with bookings or waitlist entries. On a
 * multi-instance or serverless deployment each instance has its own window, so the
 * effective limit is multiplied by the number of instances: put a stricter limit at
 * the edge (proxy, WAF) before exposing the page at scale.
 */

export interface RateLimitRule {
    /** Maximum number of requests in the window */
    limit: number;
    /** Window length in milliseconds */
    windowMs: number;
}

export interface RateLimitDecision {
    allowed: boolean;
    remaining: number;
    /** Seconds until a request is accepted again (0 when allowed) */
    retryAfterSeconds: number;
}

export class SlidingWindowRateLimiter {
    private hits = new Map<string, number[]>();
    private lastSweep = 0;

    constructor(private readonly rule: RateLimitRule) {}

    check(key: string, now: number = Date.now()): RateLimitDecision {
        this.sweep(now);
        const windowStart = now - this.rule.windowMs;
        const recent = (this.hits.get(key) || []).filter(ts => ts > windowStart);

        if (recent.length >= this.rule.limit) {
            this.hits.set(key, recent);
            const oldest = recent[0];
            return { allowed: false, remaining: 0, retryAfterSeconds: Math.max(1, Math.ceil((oldest + this.rule.windowMs - now) / 1000)) };
        }

        recent.push(now);
        this.hits.set(key, recent);
        return { allowed: true, remaining: this.rule.limit - recent.length, retryAfterSeconds: 0 };
    }

    /** Forget keys with no recent hit, at most once per window */
    private sweep(now: number): void {
        if (now - this.lastSweep < this.rule.windowMs) return;
        this.lastSweep = now;
        const windowStart = now - this.rule.windowMs;
        for (const [key, timestamps] of this.hits) {
            if (!timestamps.some(ts => ts > windowStart)) this.hits.delete(key);
        }
    }

    reset(): void {
        this.hits.clear();
    }
}

/** Rules applied to the public routes, per client IP */
export const PUBLIC_RATE_RULES = {
    /** Catalog and availability reads */
    read: { limit: 120, windowMs: 60_000 } satisfies RateLimitRule,
    /** Booking creation, waitlist, cancel, reschedule */
    write: { limit: 10, windowMs: 10 * 60_000 } satisfies RateLimitRule,
};

type RuleName = keyof typeof PUBLIC_RATE_RULES;

const limiters: Record<RuleName, SlidingWindowRateLimiter> = {
    read: new SlidingWindowRateLimiter(PUBLIC_RATE_RULES.read),
    write: new SlidingWindowRateLimiter(PUBLIC_RATE_RULES.write),
};

/** First address of x-forwarded-for, else x-real-ip, else "unknown" */
export const clientIpFromHeaders = (headers: { get(name: string): string | null }): string => {
    const forwarded = headers.get('x-forwarded-for');
    if (forwarded) {
        const first = forwarded.split(',')[0]?.trim();
        if (first) return first;
    }
    return headers.get('x-real-ip')?.trim() || 'unknown';
};

export const checkPublicRateLimit = (rule: RuleName, ip: string, now?: number): RateLimitDecision =>
    limiters[rule].check(`${rule}:${ip}`, now);

/** Test helper */
export const resetPublicRateLimits = (): void => {
    limiters.read.reset();
    limiters.write.reset();
};
