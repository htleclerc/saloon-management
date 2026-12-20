import { describe, it, expect } from 'vitest';
import { canTransitionTimeOff, coversDate, overlappingTimeOff, rangesOverlap, timeOffDays, timeOffOn } from './timeOffRules';
import type { WorkerTimeOff } from '@/types';

const entry = (id: number, extra: Partial<WorkerTimeOff>): WorkerTimeOff => ({
    id, salonId: 1, workerId: 1, startDate: '2026-10-20', endDate: '2026-10-22', status: 'approved',
    createdAt: new Date(), updatedAt: new Date(), createdBy: 'T', updatedBy: 'T', ...extra,
});

describe('timeOffRules', () => {
    it('knows whether a date is covered, bounds included', () => {
        const e = entry(1, {});
        expect(coversDate(e, '2026-10-19')).toBe(false);
        expect(coversDate(e, '2026-10-20')).toBe(true);
        expect(coversDate(e, '2026-10-22')).toBe(true);
        expect(coversDate(e, '2026-10-23')).toBe(false);
    });

    it('finds the approved time off of a stylist on a date, ignoring pending and rejected ones', () => {
        const entries = [entry(1, { status: 'pending' }), entry(2, { workerId: 2 }), entry(3, { status: 'rejected' }), entry(4, { startDate: '2026-10-22', endDate: '2026-10-25' })];
        expect(timeOffOn(entries, 1, '2026-10-21')).toBeUndefined();
        expect(timeOffOn(entries, 1, '2026-10-24')?.id).toBe(4);
        expect(timeOffOn(entries, 2, '2026-10-21')?.id).toBe(2);
    });

    it('detects overlapping ranges and returns the conflicting entries of the same stylist', () => {
        expect(rangesOverlap({ startDate: '2026-10-20', endDate: '2026-10-22' }, { startDate: '2026-10-22', endDate: '2026-10-30' })).toBe(true);
        expect(rangesOverlap({ startDate: '2026-10-20', endDate: '2026-10-22' }, { startDate: '2026-10-23', endDate: '2026-10-30' })).toBe(false);

        const entries = [entry(1, {}), entry(2, { workerId: 2 }), entry(3, { status: 'rejected' }), entry(4, { startDate: '2026-11-01', endDate: '2026-11-02' })];
        const conflicts = overlappingTimeOff(entries, { workerId: 1, startDate: '2026-10-22', endDate: '2026-10-23', status: 'pending' });
        expect(conflicts.map(c => c.id)).toEqual([1]);
        // Editing an entry does not conflict with itself
        expect(overlappingTimeOff(entries, { id: 1, workerId: 1, startDate: '2026-10-20', endDate: '2026-10-22', status: 'approved' })).toEqual([]);
    });

    it('allows only meaningful status transitions', () => {
        expect(canTransitionTimeOff('pending', 'approved')).toBe(true);
        expect(canTransitionTimeOff('pending', 'rejected')).toBe(true);
        expect(canTransitionTimeOff('approved', 'rejected')).toBe(true);
        expect(canTransitionTimeOff('rejected', 'approved')).toBe(true);
        expect(canTransitionTimeOff('approved', 'pending')).toBe(false);
        expect(canTransitionTimeOff('approved', 'approved')).toBe(false);
    });

    it('counts calendar days inclusively', () => {
        expect(timeOffDays({ startDate: '2026-10-20', endDate: '2026-10-20' })).toBe(1);
        expect(timeOffDays({ startDate: '2026-10-20', endDate: '2026-10-22' })).toBe(3);
        expect(timeOffDays({ startDate: '2026-12-30', endDate: '2027-01-02' })).toBe(4);
    });
});
