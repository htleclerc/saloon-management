import { describe, it, expect } from 'vitest';
import { describeWorkingIssue, workingIssuesAt } from './scheduleRules';
import type { OpeningHours, WorkerTimeOff } from '@/types';

// 2026-10-19 is a Monday
const opening: OpeningHours[] = [
    { day: 'monday', isOpen: true, openTime: '09:00', closeTime: '18:00' },
    { day: 'sunday', isOpen: false, openTime: '09:00', closeTime: '18:00' },
];

const nadine = { id: 1, name: 'Nadine', weeklySchedule: { Mon: { active: true, start: '10:00', end: '14:00' } } };
const kevine = { id: 2, name: 'Kevine' };
const falone = { id: 3, name: 'Falone', weeklySchedule: { Mon: { active: false, start: '09:00', end: '18:00' } } };

const timeOffs: WorkerTimeOff[] = [
    { id: 7, salonId: 1, workerId: 2, startDate: '2026-10-19', endDate: '2026-10-20', reason: 'Holiday', status: 'approved', createdAt: new Date(), updatedAt: new Date(), createdBy: 'x', updatedBy: 'x' },
];

describe('workingIssuesAt', () => {
    it('accepts a stylist whose own hours cover the slot', () => {
        expect(workingIssuesAt([nadine], '2026-10-19', '10:00', 120, opening, timeOffs)).toEqual([]);
    });

    it('flags a slot that ends after the stylist leaves', () => {
        const issues = workingIssuesAt([nadine], '2026-10-19', '13:00', 90, opening, timeOffs);
        expect(issues).toHaveLength(1);
        expect(issues[0].reason).toBe('outside_hours');
        expect(describeWorkingIssue(issues[0], '2026-10-19')).toBe('Nadine works 10:00-14:00 on 2026-10-19');
    });

    it('flags an approved time off, with its reason', () => {
        const issues = workingIssuesAt([kevine], '2026-10-19', '10:00', 60, opening, timeOffs);
        expect(issues).toHaveLength(1);
        expect(issues[0].reason).toBe('off');
        expect(describeWorkingIssue(issues[0], '2026-10-19')).toBe('Kevine is off on 2026-10-19 (Holiday)');
    });

    it('flags a rest day of the weekly schedule and a closed salon day', () => {
        expect(workingIssuesAt([falone], '2026-10-19', '10:00', 60, opening)).toMatchObject([{ reason: 'off' }]);
        // Sunday: Kevine follows the salon hours, which are closed
        expect(workingIssuesAt([kevine], '2026-10-25', '10:00', 60, opening)).toMatchObject([{ reason: 'off' }]);
    });

    it('reports every stylist of a shared booking that has an issue', () => {
        const issues = workingIssuesAt([nadine, kevine, falone], '2026-10-19', '10:00', 60, opening, timeOffs);
        expect(issues.map(i => i.worker.id)).toEqual([2, 3]);
    });
});
