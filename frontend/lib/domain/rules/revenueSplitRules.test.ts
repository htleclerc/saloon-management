import { describe, it, expect } from 'vitest';
import {
    describeShares,
    equalShares,
    hasCustomShares,
    orderTeam,
    proRataShares,
    resolveBookingShares,
    shareAmounts,
    validateBookingShares,
} from './revenueSplitRules';

const total = (shares: { percentage: number }[]) => Math.round(shares.reduce((s, x) => s + x.percentage, 0) * 100) / 100;

describe('revenueSplitRules (RG-B09)', () => {
    describe('orderTeam', () => {
        it('puts the primary stylist first and removes duplicates', () => {
            expect(orderTeam([3, 1, 3, 2], 1)).toEqual([1, 3, 2]);
        });

        it('keeps the order when the primary is unknown', () => {
            expect(orderTeam([3, 1], 9)).toEqual([3, 1]);
            expect(orderTeam([3, 1])).toEqual([3, 1]);
        });
    });

    describe('equalShares', () => {
        it('splits 50/50 between two stylists', () => {
            expect(equalShares([1, 2])).toEqual([{ workerId: 1, percentage: 50 }, { workerId: 2, percentage: 50 }]);
        });

        it('gives the rounding remainder to the first stylist so the total is exactly 100', () => {
            const shares = equalShares([1, 2, 3]);
            expect(shares.map(s => s.percentage)).toEqual([33.34, 33.33, 33.33]);
            expect(total(shares)).toBe(100);
            expect(total(equalShares([1, 2, 3, 4, 5, 6, 7]))).toBe(100);
        });

        it('gives everything to a stylist working alone and nothing to an empty team', () => {
            expect(equalShares([4])).toEqual([{ workerId: 4, percentage: 100 }]);
            expect(equalShares([])).toEqual([]);
        });
    });

    describe('proRataShares', () => {
        it('follows the time worked: 6 h and 2 h on an 8 h style', () => {
            expect(proRataShares([{ workerId: 1, minutes: 360 }, { workerId: 2, minutes: 120 }])).toEqual([
                { workerId: 1, percentage: 75 },
                { workerId: 2, percentage: 25 },
            ]);
        });

        it('adds up to 100 after rounding, the difference going to the longest shift', () => {
            const shares = proRataShares([{ workerId: 1, minutes: 100 }, { workerId: 2, minutes: 100 }, { workerId: 3, minutes: 100 }]);
            expect(total(shares)).toBe(100);
            const uneven = proRataShares([{ workerId: 1, minutes: 200 }, { workerId: 2, minutes: 70 }, { workerId: 3, minutes: 30 }]);
            expect(total(uneven)).toBe(100);
            expect(uneven[0].percentage).toBeGreaterThan(uneven[1].percentage);
        });

        it('falls back to an equal split when no time is entered', () => {
            expect(proRataShares([{ workerId: 1, minutes: 0 }, { workerId: 2, minutes: Number.NaN }])).toEqual(equalShares([1, 2]));
        });

        it('ignores negative times', () => {
            expect(proRataShares([{ workerId: 1, minutes: 120 }, { workerId: 2, minutes: -60 }])).toEqual([
                { workerId: 1, percentage: 100 },
                { workerId: 2, percentage: 0 },
            ]);
        });
    });

    describe('validateBookingShares', () => {
        it('accepts a split covering the whole team and adding up to 100', () => {
            expect(validateBookingShares([1, 2], [{ workerId: 2, percentage: 40 }, { workerId: 1, percentage: 60 }])).toBeNull();
            expect(validateBookingShares([1, 2, 3], equalShares([1, 2, 3]))).toBeNull();
        });

        it('refuses a split that does not add up to 100', () => {
            expect(validateBookingShares([1, 2], [{ workerId: 1, percentage: 60 }, { workerId: 2, percentage: 30 }])).toMatch(/100%/);
        });

        it('refuses a missing, unknown or duplicated stylist', () => {
            expect(validateBookingShares([1, 2], [{ workerId: 1, percentage: 100 }])).toMatch(/exactly once/);
            expect(validateBookingShares([1, 2], [{ workerId: 1, percentage: 50 }, { workerId: 9, percentage: 50 }])).toMatch(/exactly once/);
            expect(validateBookingShares([1, 2], [{ workerId: 1, percentage: 50 }, { workerId: 1, percentage: 50 }])).toMatch(/exactly once/);
        });

        it('refuses a share outside 0-100', () => {
            expect(validateBookingShares([1, 2], [{ workerId: 1, percentage: 120 }, { workerId: 2, percentage: -20 }])).toMatch(/between 0 and 100/);
        });

        it('refuses a split on a booking with a single stylist', () => {
            expect(validateBookingShares([1], [{ workerId: 1, percentage: 100 }])).toMatch(/several stylists/);
        });
    });

    describe('resolveBookingShares', () => {
        it('uses the split stored by the manager, in the team order', () => {
            const stored = [{ workerId: 2, percentage: 30 }, { workerId: 1, percentage: 70 }];
            expect(hasCustomShares([1, 2], stored)).toBe(true);
            expect(resolveBookingShares([1, 2], stored)).toEqual([{ workerId: 1, percentage: 70 }, { workerId: 2, percentage: 30 }]);
        });

        it('falls back to an equal split when nothing is stored', () => {
            expect(hasCustomShares([1, 2], undefined)).toBe(false);
            expect(resolveBookingShares([1, 2], [])).toEqual(equalShares([1, 2]));
        });

        it('ignores a stored split that no longer matches the team', () => {
            const stored = [{ workerId: 1, percentage: 70 }, { workerId: 2, percentage: 30 }];
            expect(hasCustomShares([1, 2, 3], stored)).toBe(false);
            expect(resolveBookingShares([1, 2, 3], stored)).toEqual(equalShares([1, 2, 3]));
        });
    });

    describe('shareAmounts', () => {
        it('converts the split to amounts', () => {
            expect(shareAmounts(270, [{ workerId: 1, percentage: 60 }, { workerId: 2, percentage: 40 }]).map(a => a.amount)).toEqual([162, 108]);
        });

        it('keeps the amounts equal to the total despite the rounding', () => {
            const amounts = shareAmounts(100, equalShares([1, 2, 3]));
            expect(amounts.reduce((s, a) => s + a.amount, 0)).toBeCloseTo(100, 2);
            const odd = shareAmounts(199.99, equalShares([1, 2]));
            expect(Math.round(odd.reduce((s, a) => s + a.amount, 0) * 100) / 100).toBe(199.99);
        });

        it('returns zero amounts for a missing or negative total', () => {
            expect(shareAmounts(Number.NaN, equalShares([1, 2])).map(a => a.amount)).toEqual([0, 0]);
            expect(shareAmounts(-50, equalShares([1, 2])).map(a => a.amount)).toEqual([0, 0]);
        });
    });

    it('describes a split for the audit trail', () => {
        expect(describeShares([{ workerId: 1, percentage: 62.5 }, { workerId: 2, percentage: 37.5 }])).toBe('62.5% / 37.5%');
    });
});
