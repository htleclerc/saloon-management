/**
 * Revenue split of a shared booking (RG-B09)
 *
 * When several stylists work on the same booking, the manager decides which share of the
 * revenue goes to each of them. Without a decision the split is equal; a pro rata of the
 * time each stylist worked can be computed as a starting point.
 *
 * Pure functions, no I/O. Percentages always carry at most two decimals and add up to 100.
 */

import type { BookingWorkerShare } from '@/types';

/** Tolerance when checking that percentages add up to 100 (two-decimal rounding) */
const TOTAL_TOLERANCE = 0.01;

const round2 = (n: number): number => Math.round(n * 100) / 100;

const sumOf = (shares: Pick<BookingWorkerShare, 'percentage'>[]): number =>
    round2(shares.reduce((sum, s) => sum + s.percentage, 0));

/** Workers in a stable order with the primary stylist first (the remainder of a rounding goes to them) */
export const orderTeam = (workerIds: number[], primaryWorkerId?: number): number[] => {
    const unique = Array.from(new Set(workerIds));
    if (primaryWorkerId === undefined || !unique.includes(primaryWorkerId)) return unique;
    return [primaryWorkerId, ...unique.filter(id => id !== primaryWorkerId)];
};

/**
 * Equal split. The cents lost by the rounding go to the first stylist so the total is exactly 100
 * (3 stylists: 33.34 / 33.33 / 33.33).
 */
export const equalShares = (workerIds: number[]): BookingWorkerShare[] => {
    const unique = Array.from(new Set(workerIds));
    if (unique.length === 0) return [];
    const base = Math.floor(10000 / unique.length) / 100;
    const first = round2(100 - base * (unique.length - 1));
    return unique.map((workerId, index) => ({ workerId, percentage: index === 0 ? first : base }));
};

/**
 * Split proportional to the time each stylist worked on the booking.
 * Falls back to an equal split when no time is given.
 */
export const proRataShares = (entries: { workerId: number; minutes: number }[]): BookingWorkerShare[] => {
    const clean = entries.map(e => ({ workerId: e.workerId, minutes: Number.isFinite(e.minutes) && e.minutes > 0 ? e.minutes : 0 }));
    const total = clean.reduce((sum, e) => sum + e.minutes, 0);
    if (total <= 0) return equalShares(clean.map(e => e.workerId));

    const shares = clean.map(e => ({ workerId: e.workerId, percentage: round2((e.minutes / total) * 100) }));
    // The rounding difference goes to the stylist who worked the most
    const diff = round2(100 - sumOf(shares));
    if (diff !== 0) {
        const anchor = shares.reduce((best, s, index) => (s.percentage > shares[best].percentage ? index : best), 0);
        shares[anchor] = { ...shares[anchor], percentage: round2(shares[anchor].percentage + diff) };
    }
    return shares;
};

/**
 * Check a split entered by the manager against the team of the booking.
 * Returns an error message, or null when the split is valid.
 */
export const validateBookingShares = (workerIds: number[], shares: BookingWorkerShare[]): string | null => {
    const team = Array.from(new Set(workerIds));
    if (team.length < 2) return 'Only a booking shared by several stylists can be split';

    const listed = shares.map(s => s.workerId);
    const sameTeam = listed.length === team.length
        && new Set(listed).size === listed.length
        && listed.every(id => team.includes(id));
    if (!sameTeam) return 'The split must list each stylist of the booking exactly once';

    if (shares.some(s => !Number.isFinite(s.percentage) || s.percentage < 0 || s.percentage > 100)) {
        return 'Each share must be between 0 and 100';
    }
    if (Math.abs(sumOf(shares) - 100) > TOTAL_TOLERANCE) return 'The shares must add up to 100%';
    return null;
};

/** True when a stored split still matches the team (a team change makes it obsolete) */
export const hasCustomShares = (workerIds: number[], stored?: BookingWorkerShare[]): boolean =>
    !!stored && stored.length > 0 && validateBookingShares(workerIds, stored) === null;

/**
 * Split to apply to a booking: the one stored by the manager when it still matches the team,
 * otherwise an equal split. Result follows the order of `workerIds`.
 */
export const resolveBookingShares = (workerIds: number[], stored?: BookingWorkerShare[]): BookingWorkerShare[] => {
    const team = Array.from(new Set(workerIds));
    if (!hasCustomShares(team, stored)) return equalShares(team);
    return team.map(workerId => ({
        workerId,
        percentage: round2(stored!.find(s => s.workerId === workerId)!.percentage),
    }));
};

export interface WorkerShareAmount extends BookingWorkerShare {
    amount: number;
}

/**
 * Amount of each stylist for a total, rounded to cents. The cents lost by the rounding
 * go to the first stylist so the amounts add up to the total.
 */
export const shareAmounts = (total: number, shares: BookingWorkerShare[]): WorkerShareAmount[] => {
    const safeTotal = Number.isFinite(total) && total > 0 ? round2(total) : 0;
    const amounts = shares.map(s => ({ ...s, amount: round2((safeTotal * s.percentage) / 100) }));
    if (amounts.length === 0) return amounts;
    const diff = round2(safeTotal - amounts.reduce((sum, a) => sum + a.amount, 0));
    if (diff !== 0 && Math.abs(sumOf(shares) - 100) <= TOTAL_TOLERANCE) {
        amounts[0] = { ...amounts[0], amount: round2(amounts[0].amount + diff) };
    }
    return amounts;
};

/** "60% / 40%" - used in the audit trail of the booking */
export const describeShares = (shares: BookingWorkerShare[]): string =>
    shares.map(s => `${round2(s.percentage)}%`).join(' / ');
