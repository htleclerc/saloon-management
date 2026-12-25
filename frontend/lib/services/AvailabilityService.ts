/**
 * AvailabilityService
 *
 * Bookable start times of a salon day for the staff booking page, computed with the
 * same rule as the public booking page (lib/domain/rules/availabilityRules): salon
 * opening hours, slot interval, existing bookings, and the working hours and time off
 * of the stylists (lib/domain/rules/scheduleRules).
 */

import { BaseService } from './BaseService';
import type { Booking, OpeningHours, SalonWorker, WorkerTimeOff } from '@/types';
import {
    computeAvailability,
    weekdayOf,
    type AvailabilityBooking,
    type AvailabilitySlot,
    type WorkerDayWindow,
} from '@/lib/domain/rules/availabilityRules';
import { workerHoursOn, type WorkerDayHours } from '@/lib/domain/rules/scheduleRules';

export interface SalonSlotQuery {
    /** Day to compute, YYYY-MM-DD */
    date: string;
    /** Duration of the services and extras, in minutes */
    duration: number;
    /** Stylists chosen by the staff; empty = any stylist */
    workerIds?: number[];
    /** Booking being edited: its own slot is free again */
    excludeBookingId?: number;
    /** Current time, to hide start times already in the past today */
    now?: Date;
}

export interface SalonDayAvailability {
    slots: AvailabilitySlot[];
    /** Working hours of every active stylist that day (off = time off or rest day) */
    workerHours: Record<number, WorkerDayHours>;
    /** The salon itself is closed that day */
    closed: boolean;
}

/** Used when the salon has not filled its opening hours yet */
const DEFAULT_OPENING_HOURS: OpeningHours[] = (['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const)
    .map(day => ({ day, isOpen: day !== 'sunday', openTime: '09:00', closeTime: '18:00' }));

const INACTIVE_STATUSES = ['Cancelled', 'Closed'];

export class AvailabilityService extends BaseService {
    /** Active stylists of the salon */
    private async activeWorkers(salonId: number): Promise<SalonWorker[]> {
        const workers = await this.provider.getWorkers(salonId);
        return workers.filter(w => w.isActive !== false && w.status !== 'Inactive');
    }

    /** Approved time off covering a date; never throws (an older database has no table yet) */
    private async approvedTimeOff(salonId: number, date: string): Promise<WorkerTimeOff[]> {
        try {
            return await this.provider.getWorkerTimeOffs(salonId, { from: date, to: date, status: 'approved' });
        } catch {
            return [];
        }
    }

    /** Opening hours of the salon, with a sensible default when none is set */
    private async openingHours(salonId: number): Promise<{ hours: OpeningHours[]; slotInterval: number }> {
        const settings = await this.provider.getSalonSettings(salonId).catch(() => null);
        const hours = settings?.openingHours && settings.openingHours.length > 0 ? settings.openingHours : DEFAULT_OPENING_HOURS;
        return { hours, slotInterval: settings?.bookingSlotDuration || 30 };
    }

    /** Working hours of every active stylist on a date */
    async getWorkerHours(salonId: number, date: string): Promise<Record<number, WorkerDayHours>> {
        const [workers, timeOffs, { hours }] = await Promise.all([
            this.activeWorkers(salonId),
            this.approvedTimeOff(salonId, date),
            this.openingHours(salonId),
        ]);
        const result: Record<number, WorkerDayHours> = {};
        for (const w of workers) {
            result[w.id] = workerHoursOn(w, date, hours, timeOffs);
        }
        return result;
    }

    /** Bookings of the day as the availability rule expects them (team resolved) */
    private async dayBookings(salonId: number, date: string, excludeBookingId?: number): Promise<AvailabilityBooking[]> {
        const bookings = await this.provider.getBookingsByDate(salonId, date);
        const result: AvailabilityBooking[] = [];
        for (const b of bookings as Booking[]) {
            if (b.id === excludeBookingId) continue;
            if (b.isActive === false || INACTIVE_STATUSES.includes(b.status)) continue;
            const workerIds = b.workerIds ?? (await this.provider.getBookingWorkers(b.id)).map(w => w.id);
            result.push({ id: b.id, time: b.time, duration: b.duration, workerIds, status: b.status });
        }
        return result;
    }

    /**
     * Start times of a day for the staff booking page. With several stylists chosen
     * (shared service), a time is available only when every one of them is free.
     */
    async getDaySlots(salonId: number, query: SalonSlotQuery): Promise<SalonDayAvailability> {
        const [workers, timeOffs, { hours, slotInterval }, bookings] = await Promise.all([
            this.activeWorkers(salonId),
            this.approvedTimeOff(salonId, query.date),
            this.openingHours(salonId),
            this.dayBookings(salonId, query.date, query.excludeBookingId),
        ]);

        const workerHours: Record<number, WorkerDayHours> = {};
        const windows: Record<number, WorkerDayWindow> = {};
        for (const w of workers) {
            const h = workerHoursOn(w, query.date, hours, timeOffs);
            workerHours[w.id] = h;
            windows[w.id] = { active: h.active, start: h.start, end: h.end };
        }

        const base = {
            date: query.date,
            openingHours: hours,
            slotInterval,
            duration: query.duration,
            bookings,
            workerIds: workers.map(w => w.id),
            workerHours: windows,
            now: query.now,
            // The staff may book right away
            minLeadMinutes: 0,
        };

        const requested = Array.from(new Set(query.workerIds || [])).filter(id => windows[id] !== undefined);
        let slots: AvailabilitySlot[];
        if (requested.length <= 1) {
            slots = computeAvailability({ ...base, requestedWorkerId: requested[0] });
        } else {
            const perWorker = requested.map(id => computeAvailability({ ...base, requestedWorkerId: id }));
            slots = perWorker[0].map((slot, i) => ({
                ...slot,
                available: perWorker.every(list => list[i]?.available),
                freeWorkerIds: requested.filter(id => perWorker.every(list => list[i]?.freeWorkerIds.includes(id))),
            }));
        }

        const day = hours.find(h => h.day === weekdayOf(query.date));
        return { slots, workerHours, closed: !day || !day.isOpen };
    }
}

export const availabilityService = new AvailabilityService();
