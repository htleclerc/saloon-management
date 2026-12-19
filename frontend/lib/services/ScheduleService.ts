/**
 * ScheduleService
 *
 * Stylist planning fed by real bookings: a day timeline for the whole team,
 * a week grid, and the schedule of one stylist (used by "my schedule").
 * Pure computation lives in lib/domain/rules/scheduleRules.
 */

import { BaseService } from './BaseService';
import type { Booking, SalonWorker, OpeningHours, WorkerTimeOff } from '@/types';
import {
    buildDaySchedule,
    buildWeekSchedule,
    buildWorkerDay,
    weekDates,
    weekStartOf,
    type DaySchedule,
    type WeekSchedule,
    type WorkerDaySchedule,
} from '@/lib/domain/rules/scheduleRules';

/** Enough rows for a very busy week; the provider paginates at 50 by default */
const SCHEDULE_PAGE = { page: 1, perPage: 1000 };

export interface WorkerWeekSchedule {
    worker: SalonWorker;
    weekStart: string;
    days: WorkerDaySchedule[];
    totalBookedMinutes: number;
    totalBookings: number;
}

export class ScheduleService extends BaseService {
    private async loadContext(salonId: number, startDate: string, endDate: string): Promise<{ workers: SalonWorker[]; bookings: Booking[]; openingHours?: OpeningHours[]; timeOffs: WorkerTimeOff[] }> {
        const [workers, page, settings, timeOffs] = await Promise.all([
            this.provider.getWorkers(salonId),
            this.provider.getBookings(salonId, { startDate, endDate, isActive: true }, SCHEDULE_PAGE),
            this.provider.getSalonSettings(salonId).catch(() => null),
            this.provider.getWorkerTimeOffs(salonId, { from: startDate, to: endDate, status: 'approved' }).catch(() => [] as WorkerTimeOff[]),
        ]);
        // The local provider ignores filters: keep the range check here too
        const bookings = page.data.filter(b => b.date >= startDate && b.date <= endDate);
        return {
            workers: workers.filter(w => w.isActive !== false && w.status !== 'Inactive'),
            bookings,
            openingHours: settings?.openingHours,
            timeOffs,
        };
    }

    /** Timeline of every active stylist on one day */
    async getDaySchedule(salonId: number, date: string): Promise<DaySchedule> {
        const { workers, bookings, openingHours, timeOffs } = await this.loadContext(salonId, date, date);
        return buildDaySchedule(date, workers, bookings, openingHours, timeOffs);
    }

    /** Week grid (Monday to Sunday) for every active stylist */
    async getWeekSchedule(salonId: number, anyDateInWeek: string): Promise<WeekSchedule & { workers: SalonWorker[] }> {
        const weekStart = weekStartOf(anyDateInWeek);
        const days = weekDates(weekStart);
        const { workers, bookings, openingHours, timeOffs } = await this.loadContext(salonId, days[0], days[6]);
        return { ...buildWeekSchedule(weekStart, workers, bookings, openingHours, timeOffs), workers };
    }

    /** One stylist's week, with totals */
    async getWorkerWeekSchedule(salonId: number, workerId: number, anyDateInWeek: string): Promise<WorkerWeekSchedule | null> {
        const worker = await this.provider.getWorker(workerId);
        if (!worker) return null;
        const weekStart = weekStartOf(anyDateInWeek);
        const dates = weekDates(weekStart);
        const { bookings, openingHours, timeOffs } = await this.loadContext(salonId, dates[0], dates[6]);
        const days = dates.map(date => buildWorkerDay(worker, date, bookings, openingHours, timeOffs));
        return {
            worker,
            weekStart,
            days,
            totalBookedMinutes: days.reduce((sum, d) => sum + d.bookedMinutes, 0),
            totalBookings: days.reduce((sum, d) => sum + d.blocks.length, 0),
        };
    }

    /**
     * The stylist record of a logged-in user: by user link first, then by e-mail,
     * then by the worker id carried in the session.
     */
    async findWorkerForUser(salonId: number, user: { id?: number; email?: string; workerId?: number }): Promise<SalonWorker | null> {
        const workers = await this.provider.getWorkers(salonId);
        const byUser = user.id ? workers.find(w => w.userId === user.id) : undefined;
        if (byUser) return byUser;
        const email = user.email?.toLowerCase();
        const byEmail = email ? workers.find(w => w.email?.toLowerCase() === email) : undefined;
        if (byEmail) return byEmail;
        return user.workerId ? workers.find(w => w.id === user.workerId) || null : null;
    }
}

export const scheduleService = new ScheduleService();
