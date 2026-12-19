/**
 * Time off rules
 *
 * Pure helpers on stylist time off: which entries cover a date, overlaps
 * between entries, and status transitions.
 */

import type { TimeOffStatus, WorkerTimeOff } from '@/types';

type TimeOffLike = Pick<WorkerTimeOff, 'workerId' | 'startDate' | 'endDate' | 'status'>;

/** True when the ISO date falls inside the entry (inclusive bounds) */
export const coversDate = (entry: Pick<WorkerTimeOff, 'startDate' | 'endDate'>, date: string): boolean =>
    entry.startDate <= date && date <= entry.endDate;

/** Approved time off of a stylist covering a date, if any */
export const timeOffOn = <T extends TimeOffLike>(entries: T[], workerId: number, date: string): T | undefined =>
    entries.find(e => e.workerId === workerId && e.status === 'approved' && coversDate(e, date));

/** True when the two date ranges share at least one day */
export const rangesOverlap = (a: Pick<WorkerTimeOff, 'startDate' | 'endDate'>, b: Pick<WorkerTimeOff, 'startDate' | 'endDate'>): boolean =>
    a.startDate <= b.endDate && b.startDate <= a.endDate;

/** Existing non-rejected entries of the same stylist that overlap the candidate */
export const overlappingTimeOff = <T extends TimeOffLike & { id?: number }>(entries: T[], candidate: TimeOffLike & { id?: number }): T[] =>
    entries.filter(e =>
        e.workerId === candidate.workerId &&
        e.status !== 'rejected' &&
        (candidate.id === undefined || e.id !== candidate.id) &&
        rangesOverlap(e, candidate)
    );

const TRANSITIONS: Record<TimeOffStatus, TimeOffStatus[]> = {
    pending: ['approved', 'rejected'],
    approved: ['rejected'],
    rejected: ['approved'],
};

export const canTransitionTimeOff = (from: TimeOffStatus, to: TimeOffStatus): boolean => TRANSITIONS[from]?.includes(to) ?? false;

/** Number of calendar days of an entry (inclusive) */
export const timeOffDays = (entry: Pick<WorkerTimeOff, 'startDate' | 'endDate'>): number => {
    const [sy, sm, sd] = entry.startDate.split('-').map(Number);
    const [ey, em, ed] = entry.endDate.split('-').map(Number);
    const start = Date.UTC(sy, sm - 1, sd);
    const end = Date.UTC(ey, em - 1, ed);
    return Math.max(0, Math.round((end - start) / 86_400_000)) + 1;
};
