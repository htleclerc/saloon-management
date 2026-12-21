/**
 * Schedule rules
 *
 * Pure functions turning bookings into a stylist planning: which stylist works
 * when, what is booked on each day, how loaded each day is. Used by the team
 * schedule page (manager) and "my schedule" (stylist).
 */

import type { Booking, BookingStatus, OpeningHours, SalonWorker, ScheduleDay, WorkerTimeOff } from '@/types';
import { timeOffOn } from './timeOffRules';
import { toMinutes, toTimeString, weekdayOf } from './availabilityRules';

/** Keys used by SalonWorker.weeklySchedule ("Mon" ... "Sun"), indexed from Monday */
export const WEEK_DAY_KEYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
export type WeekDayKey = (typeof WEEK_DAY_KEYS)[number];

/** Statuses that occupy a stylist on the planning */
const PLANNED_STATUSES: BookingStatus[] = ['Created', 'Pending', 'PendingApproval', 'Confirmed', 'Rescheduled', 'Started', 'Finished', 'Closed'];

export interface ScheduleBlock {
    bookingId: number;
    date: string;
    time: string;
    endTime: string;
    duration: number;
    status: BookingStatus;
    clientName: string;
    serviceIds: number[];
    /** This stylist was booked first; others on the booking assist */
    isPrimary: boolean;
    /** Other stylists on the same booking (shared service) */
    sharedWithIds: number[];
    depositStatus?: string;
}

export interface WorkerDayHours {
    active: boolean;
    start: string;
    end: string;
    /** Set when the stylist is off because of an approved time off */
    timeOff?: Pick<WorkerTimeOff, 'id' | 'startDate' | 'endDate' | 'reason'>;
}

export interface WorkerDaySchedule {
    workerId: number;
    date: string;
    hours: WorkerDayHours;
    blocks: ScheduleBlock[];
    bookedMinutes: number;
    /** Minutes available in the working hours and not booked (0 when off) */
    freeMinutes: number;
    /** Booked share of the working hours, 0..1 (0 when off) */
    load: number;
}

export interface DaySchedule {
    date: string;
    workers: WorkerDaySchedule[];
    /** Earliest start and latest end of the day across working hours and blocks, in minutes */
    rangeStart: number;
    rangeEnd: number;
}

export interface WeekSchedule {
    weekStart: string;
    days: string[];
    /** workerId -> date -> schedule */
    byWorker: Record<number, Record<string, WorkerDaySchedule>>;
}

// ------------------------------------------------------------
// Dates
// ------------------------------------------------------------

export const toIsoDate = (d: Date): string =>
    `${d.getFullYear()}-${(d.getMonth() + 1).toString().padStart(2, '0')}-${d.getDate().toString().padStart(2, '0')}`;

const parseIso = (date: string): Date => {
    const [y, m, d] = date.split('-').map(Number);
    return new Date(y, m - 1, d);
};

/** Monday of the week containing `date` */
export const weekStartOf = (date: string): string => {
    const d = parseIso(date);
    const day = d.getDay() || 7; // Sunday -> 7
    d.setDate(d.getDate() - (day - 1));
    return toIsoDate(d);
};

export const addDays = (date: string, days: number): string => {
    const d = parseIso(date);
    d.setDate(d.getDate() + days);
    return toIsoDate(d);
};

/** The seven dates of the week starting on `weekStart` */
export const weekDates = (weekStart: string): string[] => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

/** "Mon" ... "Sun" for a date */
export const weekDayKeyOf = (date: string): WeekDayKey => {
    const idx = (parseIso(date).getDay() + 6) % 7;
    return WEEK_DAY_KEYS[idx];
};

// ------------------------------------------------------------
// Working hours
// ------------------------------------------------------------

/**
 * Working hours of a stylist on a date: off when an approved time off covers the
 * date; else their own weekly schedule when set, else the salon opening hours,
 * else 09:00-18:00 Monday to Saturday.
 */
export const workerHoursOn = (
    worker: Pick<SalonWorker, 'id' | 'weeklySchedule'>,
    date: string,
    openingHours?: OpeningHours[],
    timeOffs?: WorkerTimeOff[]
): WorkerDayHours => {
    const off = timeOffs ? timeOffOn(timeOffs, worker.id, date) : undefined;
    if (off) {
        const base = baseHoursOn(worker, date, openingHours);
        return { active: false, start: base.start, end: base.end, timeOff: { id: off.id, startDate: off.startDate, endDate: off.endDate, reason: off.reason } };
    }
    return baseHoursOn(worker, date, openingHours);
};

const baseHoursOn = (worker: Pick<SalonWorker, 'weeklySchedule'>, date: string, openingHours?: OpeningHours[]): WorkerDayHours => {
    const own: ScheduleDay | undefined = worker.weeklySchedule?.[weekDayKeyOf(date)];
    if (own) return { active: !!own.active, start: own.start || '09:00', end: own.end || '18:00' };

    const salonDay = openingHours?.find(h => h.day === weekdayOf(date));
    if (salonDay) return { active: !!salonDay.isOpen, start: salonDay.openTime, end: salonDay.closeTime };

    return { active: weekDayKeyOf(date) !== 'Sun', start: '09:00', end: '18:00' };
};

export type WorkingIssueReason = 'off' | 'outside_hours';

export interface WorkingIssue {
    worker: Pick<SalonWorker, 'id' | 'name' | 'weeklySchedule'>;
    hours: WorkerDayHours;
    reason: WorkingIssueReason;
}

/**
 * Stylists who cannot take a slot: off that day (time off or rest day), or working
 * hours that do not cover the whole slot. Used before a staff booking is saved.
 */
export const workingIssuesAt = (
    workers: Pick<SalonWorker, 'id' | 'name' | 'weeklySchedule'>[],
    date: string,
    time: string,
    duration: number,
    openingHours?: OpeningHours[],
    timeOffs?: WorkerTimeOff[]
): WorkingIssue[] => {
    const start = toMinutes(time);
    const end = start + Math.max(0, duration);
    const issues: WorkingIssue[] = [];
    for (const worker of workers) {
        const hours = workerHoursOn(worker, date, openingHours, timeOffs);
        if (!hours.active) {
            issues.push({ worker, hours, reason: 'off' });
        } else if (start < toMinutes(hours.start) || end > toMinutes(hours.end)) {
            issues.push({ worker, hours, reason: 'outside_hours' });
        }
    }
    return issues;
};

/** Human readable reason of a working issue, for error messages */
export const describeWorkingIssue = (issue: WorkingIssue, date: string): string => {
    if (issue.reason === 'off') {
        const why = issue.hours.timeOff?.reason ? ` (${issue.hours.timeOff.reason})` : '';
        return `${issue.worker.name} is off on ${date}${why}`;
    }
    return `${issue.worker.name} works ${issue.hours.start}-${issue.hours.end} on ${date}`;
};

// ------------------------------------------------------------
// Building the planning
// ------------------------------------------------------------

export const isPlannedBooking = (booking: Pick<Booking, 'status' | 'isActive'>): boolean =>
    booking.isActive !== false && PLANNED_STATUSES.includes(booking.status);

const blockOf = (booking: Booking, workerId: number): ScheduleBlock => {
    const start = toMinutes(booking.time);
    const duration = booking.duration > 0 ? booking.duration : 30;
    return {
        bookingId: booking.id,
        date: booking.date,
        time: booking.time.slice(0, 5),
        endTime: booking.endTime ? booking.endTime.slice(0, 5) : toTimeString(start + duration),
        duration,
        status: booking.status,
        clientName: booking.clientName || '',
        serviceIds: booking.serviceIds || [],
        isPrimary: booking.primaryWorkerId === undefined ? (booking.workerIds || [])[0] === workerId : booking.primaryWorkerId === workerId,
        sharedWithIds: (booking.workerIds || []).filter(id => id !== workerId),
        depositStatus: booking.depositStatus,
    };
};

/** Minutes of `blocks` that fall inside the working hours (overlaps merged) */
const bookedMinutesWithin = (blocks: ScheduleBlock[], hours: WorkerDayHours): number => {
    if (!hours.active) return blocks.reduce((sum, b) => sum + b.duration, 0);
    const start = toMinutes(hours.start);
    const end = toMinutes(hours.end);
    const intervals = blocks
        .map(b => [Math.max(start, toMinutes(b.time)), Math.min(end, toMinutes(b.time) + b.duration)] as [number, number])
        .filter(([s, e]) => e > s)
        .sort((a, b) => a[0] - b[0]);
    let total = 0;
    let current: [number, number] | null = null;
    for (const [s, e] of intervals) {
        if (!current || s > current[1]) {
            if (current) total += current[1] - current[0];
            current = [s, e];
        } else if (e > current[1]) {
            current[1] = e;
        }
    }
    if (current) total += current[1] - current[0];
    return total;
};

export const buildWorkerDay = (worker: SalonWorker, date: string, bookings: Booking[], openingHours?: OpeningHours[], timeOffs?: WorkerTimeOff[]): WorkerDaySchedule => {
    const hours = workerHoursOn(worker, date, openingHours, timeOffs);
    const blocks = bookings
        .filter(b => b.date === date && isPlannedBooking(b) && (b.workerIds || []).includes(worker.id))
        .map(b => blockOf(b, worker.id))
        .sort((a, b) => toMinutes(a.time) - toMinutes(b.time) || a.bookingId - b.bookingId);
    const bookedMinutes = bookedMinutesWithin(blocks, hours);
    const workingMinutes = hours.active ? Math.max(0, toMinutes(hours.end) - toMinutes(hours.start)) : 0;
    return {
        workerId: worker.id,
        date,
        hours,
        blocks,
        bookedMinutes,
        freeMinutes: hours.active ? Math.max(0, workingMinutes - bookedMinutes) : 0,
        load: workingMinutes > 0 ? Math.min(1, bookedMinutes / workingMinutes) : 0,
    };
};

export const buildDaySchedule = (date: string, workers: SalonWorker[], bookings: Booking[], openingHours?: OpeningHours[], timeOffs?: WorkerTimeOff[]): DaySchedule => {
    const days = workers.map(w => buildWorkerDay(w, date, bookings, openingHours, timeOffs));
    let rangeStart = Number.POSITIVE_INFINITY;
    let rangeEnd = Number.NEGATIVE_INFINITY;
    for (const d of days) {
        if (d.hours.active) {
            rangeStart = Math.min(rangeStart, toMinutes(d.hours.start));
            rangeEnd = Math.max(rangeEnd, toMinutes(d.hours.end));
        }
        for (const b of d.blocks) {
            rangeStart = Math.min(rangeStart, toMinutes(b.time));
            rangeEnd = Math.max(rangeEnd, toMinutes(b.time) + b.duration);
        }
    }
    if (!Number.isFinite(rangeStart) || !Number.isFinite(rangeEnd)) {
        rangeStart = toMinutes('09:00');
        rangeEnd = toMinutes('18:00');
    }
    // Snap to whole hours
    rangeStart = Math.floor(rangeStart / 60) * 60;
    rangeEnd = Math.min(24 * 60, Math.ceil(rangeEnd / 60) * 60);
    return { date, workers: days, rangeStart, rangeEnd };
};

export const buildWeekSchedule = (weekStart: string, workers: SalonWorker[], bookings: Booking[], openingHours?: OpeningHours[], timeOffs?: WorkerTimeOff[]): WeekSchedule => {
    const days = weekDates(weekStart);
    const byWorker: Record<number, Record<string, WorkerDaySchedule>> = {};
    for (const worker of workers) {
        byWorker[worker.id] = {};
        for (const date of days) byWorker[worker.id][date] = buildWorkerDay(worker, date, bookings, openingHours, timeOffs);
    }
    return { weekStart, days, byWorker };
};

/** Hour labels between two minute marks, e.g. 540..1080 -> 09:00 ... 17:00 */
export const hourLabels = (rangeStart: number, rangeEnd: number): string[] => {
    const labels: string[] = [];
    for (let m = rangeStart; m < rangeEnd; m += 60) labels.push(toTimeString(m));
    return labels;
};
