import { describe, it, expect } from 'vitest';
import { buildDaySchedule, buildWeekSchedule, buildWorkerDay, hourLabels, weekDates, weekDayKeyOf, weekStartOf, workerHoursOn } from './scheduleRules';
import type { Booking, SalonWorker, OpeningHours } from '@/types';

const worker = (id: number, extra: Partial<SalonWorker> = {}): SalonWorker => ({
    id, salonId: 1, name: `W${id}`, color: '#000', status: 'Active', sharingKey: 40, isActive: true,
    createdAt: new Date(), updatedAt: new Date(), createdBy: 'T', updatedBy: 'T', ...extra,
} as SalonWorker);

const booking = (id: number, extra: Partial<Booking>): Booking => ({
    id, salonId: 1, clientId: 1, date: '2026-10-19', time: '09:00', endTime: '10:00', duration: 60, status: 'Confirmed',
    isSensitive: false, createdAt: new Date(), updatedAt: new Date(), isActive: true, createdBy: 'T', updatedBy: 'T',
    workerIds: [1], primaryWorkerId: 1, clientName: 'Marie', serviceIds: [10], ...extra,
});

const salonHours: OpeningHours[] = [
    { day: 'monday', isOpen: true, openTime: '10:00', closeTime: '19:00' },
    { day: 'sunday', isOpen: false, openTime: '00:00', closeTime: '00:00' },
];

describe('scheduleRules', () => {
    describe('dates', () => {
        it('finds the Monday of a week and its seven dates', () => {
            expect(weekStartOf('2026-10-21')).toBe('2026-10-19'); // Wednesday -> Monday
            expect(weekStartOf('2026-10-25')).toBe('2026-10-19'); // Sunday -> previous Monday
            expect(weekStartOf('2026-10-19')).toBe('2026-10-19');
            expect(weekDates('2026-10-19')).toEqual(['2026-10-19', '2026-10-20', '2026-10-21', '2026-10-22', '2026-10-23', '2026-10-24', '2026-10-25']);
            expect(weekDayKeyOf('2026-10-19')).toBe('Mon');
            expect(weekDayKeyOf('2026-10-25')).toBe('Sun');
        });
    });

    describe('workerHoursOn', () => {
        it('marks the stylist off on an approved time off, keeping the usual hours for display', () => {
            const w = worker(1, { weeklySchedule: { Mon: { active: true, start: '11:00', end: '20:00' } } });
            const timeOffs = [
                { id: 7, salonId: 1, workerId: 1, startDate: '2026-10-19', endDate: '2026-10-20', reason: 'Holiday', status: 'approved' as const, createdAt: new Date(), updatedAt: new Date(), createdBy: 'T', updatedBy: 'T' },
                { id: 8, salonId: 1, workerId: 1, startDate: '2026-10-21', endDate: '2026-10-21', status: 'pending' as const, createdAt: new Date(), updatedAt: new Date(), createdBy: 'T', updatedBy: 'T' },
            ];
            const off = workerHoursOn(w, '2026-10-19', salonHours, timeOffs);
            expect(off.active).toBe(false);
            expect(off.timeOff?.reason).toBe('Holiday');
            expect(off.start).toBe('11:00');
            // A pending request does not block the day
            expect(workerHoursOn(w, '2026-10-21', salonHours, timeOffs).timeOff).toBeUndefined();
            const day = buildWorkerDay(w, '2026-10-19', [booking(1, {})], salonHours, timeOffs);
            expect(day.hours.active).toBe(false);
            expect(day.blocks).toHaveLength(1); // the booking still shows so the manager can move it
            expect(day.freeMinutes).toBe(0);
        });

        it('prefers the stylist own weekly schedule', () => {
            const w = worker(1, { weeklySchedule: { Mon: { active: true, start: '11:00', end: '20:00' }, Tue: { active: false, start: '09:00', end: '18:00' } } });
            expect(workerHoursOn(w, '2026-10-19', salonHours)).toEqual({ active: true, start: '11:00', end: '20:00' });
            expect(workerHoursOn(w, '2026-10-20', salonHours).active).toBe(false);
        });

        it('falls back to the salon opening hours, then to 9-18 Monday to Saturday', () => {
            expect(workerHoursOn(worker(1), '2026-10-19', salonHours)).toEqual({ active: true, start: '10:00', end: '19:00' });
            expect(workerHoursOn(worker(1), '2026-10-25', salonHours).active).toBe(false);
            expect(workerHoursOn(worker(1), '2026-10-20')).toEqual({ active: true, start: '09:00', end: '18:00' });
            expect(workerHoursOn(worker(1), '2026-10-25').active).toBe(false);
        });
    });

    describe('buildWorkerDay', () => {
        it('keeps only planned bookings of that stylist on that day, sorted by time', () => {
            const bookings = [
                booking(3, { time: '14:00', endTime: '16:00', duration: 120 }),
                booking(1, { time: '09:00' }),
                booking(2, { date: '2026-10-20' }),
                booking(4, { status: 'Cancelled', time: '11:00' }),
                booking(5, { workerIds: [2], primaryWorkerId: 2, time: '12:00' }),
            ];
            const day = buildWorkerDay(worker(1), '2026-10-19', bookings);
            expect(day.blocks.map(b => b.bookingId)).toEqual([1, 3]);
            expect(day.bookedMinutes).toBe(180);
            expect(day.freeMinutes).toBe(9 * 60 - 180);
            expect(day.load).toBeCloseTo(180 / 540);
        });

        it('flags shared bookings and the primary stylist', () => {
            const shared = booking(7, { workerIds: [1, 2], primaryWorkerId: 1, duration: 600, endTime: '19:00' });
            const mine = buildWorkerDay(worker(1), '2026-10-19', [shared]);
            const assist = buildWorkerDay(worker(2), '2026-10-19', [shared]);
            expect(mine.blocks[0]).toMatchObject({ isPrimary: true, sharedWithIds: [2] });
            expect(assist.blocks[0]).toMatchObject({ isPrimary: false, sharedWithIds: [1] });
        });

        it('does not count overlapping shared time twice and clips to the working hours', () => {
            const w = worker(1, { weeklySchedule: { Mon: { active: true, start: '09:00', end: '12:00' } } });
            const bookings = [
                booking(1, { time: '09:00', duration: 120, endTime: '11:00' }),
                booking(2, { time: '10:00', duration: 240, endTime: '14:00' }), // overlaps and runs past 12:00
            ];
            const day = buildWorkerDay(w, '2026-10-19', bookings);
            expect(day.bookedMinutes).toBe(180); // 09:00-12:00
            expect(day.freeMinutes).toBe(0);
            expect(day.load).toBe(1);
        });

        it('reports a day off with zero free time but still lists its bookings', () => {
            const w = worker(1, { weeklySchedule: { Mon: { active: false, start: '09:00', end: '18:00' } } });
            const day = buildWorkerDay(w, '2026-10-19', [booking(1, {})]);
            expect(day.hours.active).toBe(false);
            expect(day.blocks).toHaveLength(1);
            expect(day.freeMinutes).toBe(0);
            expect(day.load).toBe(0);
        });
    });

    describe('buildDaySchedule / buildWeekSchedule', () => {
        it('computes the hour range covering working hours and bookings, snapped to hours', () => {
            const w2 = worker(2, { weeklySchedule: { Mon: { active: true, start: '08:30', end: '13:00' } } });
            const late = booking(9, { workerIds: [1], time: '17:30', endTime: '20:15', duration: 165 });
            const day = buildDaySchedule('2026-10-19', [worker(1), w2], [late], salonHours);
            expect(day.rangeStart).toBe(8 * 60);
            expect(day.rangeEnd).toBe(21 * 60);
            expect(hourLabels(day.rangeStart, day.rangeEnd)[0]).toBe('08:00');
            expect(hourLabels(day.rangeStart, day.rangeEnd)).toHaveLength(13);
        });

        it('defaults to 09:00-18:00 when nobody works and nothing is booked', () => {
            const day = buildDaySchedule('2026-10-25', [worker(1)], [], salonHours);
            expect(day.rangeStart).toBe(9 * 60);
            expect(day.rangeEnd).toBe(18 * 60);
        });

        it('indexes the week by stylist and date', () => {
            const week = buildWeekSchedule('2026-10-19', [worker(1)], [booking(1, {}), booking(2, { date: '2026-10-22' })]);
            expect(week.days).toHaveLength(7);
            expect(week.byWorker[1]['2026-10-19'].blocks).toHaveLength(1);
            expect(week.byWorker[1]['2026-10-22'].blocks).toHaveLength(1);
            expect(week.byWorker[1]['2026-10-20'].blocks).toHaveLength(0);
        });
    });
});
