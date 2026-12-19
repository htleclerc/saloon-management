import { describe, it, expect, beforeEach } from 'vitest';
import { SlidingWindowRateLimiter, checkPublicRateLimit, clientIpFromHeaders, resetPublicRateLimits, PUBLIC_RATE_RULES } from './rateLimit';

describe('SlidingWindowRateLimiter', () => {
    it('allows up to the limit then refuses with a retry delay', () => {
        const limiter = new SlidingWindowRateLimiter({ limit: 3, windowMs: 60_000 });
        const t0 = 1_000_000;
        expect(limiter.check('a', t0)).toEqual({ allowed: true, remaining: 2, retryAfterSeconds: 0 });
        expect(limiter.check('a', t0 + 1000).remaining).toBe(1);
        expect(limiter.check('a', t0 + 2000).remaining).toBe(0);
        const refused = limiter.check('a', t0 + 3000);
        expect(refused.allowed).toBe(false);
        expect(refused.retryAfterSeconds).toBe(57); // oldest hit at t0 expires at t0 + 60s
    });

    it('accepts again once the oldest hit leaves the window', () => {
        const limiter = new SlidingWindowRateLimiter({ limit: 2, windowMs: 10_000 });
        limiter.check('a', 0);
        limiter.check('a', 5_000);
        expect(limiter.check('a', 9_999).allowed).toBe(false);
        expect(limiter.check('a', 10_001).allowed).toBe(true);
    });

    it('keeps keys independent', () => {
        const limiter = new SlidingWindowRateLimiter({ limit: 1, windowMs: 10_000 });
        expect(limiter.check('a', 0).allowed).toBe(true);
        expect(limiter.check('b', 0).allowed).toBe(true);
        expect(limiter.check('a', 1).allowed).toBe(false);
    });

    it('forgets idle keys when sweeping', () => {
        const limiter = new SlidingWindowRateLimiter({ limit: 1, windowMs: 1_000 });
        limiter.check('a', 0);
        limiter.check('b', 5_000); // triggers a sweep: "a" is idle
        expect(limiter.check('a', 5_001).allowed).toBe(true);
    });
});

describe('public rate limits', () => {
    beforeEach(() => resetPublicRateLimits());

    it('applies the write rule per ip', () => {
        for (let i = 0; i < PUBLIC_RATE_RULES.write.limit; i++) {
            expect(checkPublicRateLimit('write', '1.2.3.4', 0).allowed).toBe(true);
        }
        expect(checkPublicRateLimit('write', '1.2.3.4', 0).allowed).toBe(false);
        expect(checkPublicRateLimit('write', '5.6.7.8', 0).allowed).toBe(true);
        expect(checkPublicRateLimit('read', '1.2.3.4', 0).allowed).toBe(true);
    });

    it('reads the client ip from proxy headers', () => {
        const headers = (map: Record<string, string>) => ({ get: (name: string) => map[name.toLowerCase()] ?? null });
        expect(clientIpFromHeaders(headers({ 'x-forwarded-for': '203.0.113.9, 10.0.0.1' }))).toBe('203.0.113.9');
        expect(clientIpFromHeaders(headers({ 'x-real-ip': '198.51.100.2' }))).toBe('198.51.100.2');
        expect(clientIpFromHeaders(headers({}))).toBe('unknown');
    });
});
