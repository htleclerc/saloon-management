/**
 * Service availability rules
 *
 * A service can be closed to booking over one or more periods (season, training,
 * supplies...). Pure helpers shared by the service form, BookingService and the
 * public booking API.
 */

import type { ServiceUnavailability } from '@/types';

export interface ServiceWithUnavailability {
    id: number;
    name: string;
    unavailablePeriods?: ServiceUnavailability[];
}

export interface UnavailableService {
    serviceId: number;
    serviceName: string;
    period: ServiceUnavailability;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** True when the ISO date falls inside the period (inclusive bounds) */
export const periodCoversDate = (period: Pick<ServiceUnavailability, 'startDate' | 'endDate'>, date: string): boolean =>
    period.startDate <= date && date <= period.endDate;

/**
 * Clean periods read from storage (JSON column): malformed entries are dropped,
 * the rest is sorted by start date.
 */
export const normalizeUnavailablePeriods = (raw: unknown): ServiceUnavailability[] => {
    if (!Array.isArray(raw)) return [];
    const periods: ServiceUnavailability[] = [];
    for (const item of raw) {
        if (!item || typeof item !== 'object') continue;
        const { startDate, endDate, reason } = item as Record<string, unknown>;
        if (typeof startDate !== 'string' || typeof endDate !== 'string') continue;
        if (!ISO_DATE.test(startDate) || !ISO_DATE.test(endDate) || endDate < startDate) continue;
        const cleanReason = typeof reason === 'string' ? reason.trim() : '';
        periods.push(cleanReason ? { startDate, endDate, reason: cleanReason } : { startDate, endDate });
    }
    return periods.sort((a, b) => a.startDate.localeCompare(b.startDate) || a.endDate.localeCompare(b.endDate));
};

/** Period closing the service on that date, if any */
export const unavailabilityOn = (periods: ServiceUnavailability[] | undefined, date: string): ServiceUnavailability | undefined =>
    (periods || []).find(p => periodCoversDate(p, date));

export const isServiceBookableOn = (service: Pick<ServiceWithUnavailability, 'unavailablePeriods'>, date: string): boolean =>
    unavailabilityOn(service.unavailablePeriods, date) === undefined;

/** Services of the selection that cannot be booked on that date */
export const findUnavailableServices = (services: ServiceWithUnavailability[], date: string): UnavailableService[] => {
    const blocked: UnavailableService[] = [];
    for (const service of services) {
        const period = unavailabilityOn(service.unavailablePeriods, date);
        if (period) blocked.push({ serviceId: service.id, serviceName: service.name, period });
    }
    return blocked;
};

/** Periods still relevant for a client: running now or starting later (sorted) */
export const currentAndUpcomingPeriods = (periods: ServiceUnavailability[] | undefined, today: string): ServiceUnavailability[] =>
    normalizeUnavailablePeriods(periods).filter(p => p.endDate >= today);

/** First date after the period closing `date`, following chained periods (YYYY-MM-DD) */
export const nextBookableDate = (periods: ServiceUnavailability[] | undefined, date: string): string => {
    let candidate = date;
    // Chained or overlapping periods: keep moving until no period covers the candidate
    for (let guard = 0; guard < 50; guard++) {
        const period = unavailabilityOn(periods, candidate);
        if (!period) return candidate;
        candidate = addDaysIso(period.endDate, 1);
    }
    return candidate;
};

/** Add days to an ISO date, computed in UTC to avoid timezone drift */
export const addDaysIso = (date: string, days: number): string => {
    const [y, m, d] = date.split('-').map(Number);
    const next = new Date(Date.UTC(y, m - 1, d + days));
    return `${next.getUTCFullYear()}-${(next.getUTCMonth() + 1).toString().padStart(2, '0')}-${next.getUTCDate().toString().padStart(2, '0')}`;
};

/** English sentence used in API errors and logs */
export const describeUnavailability = (blocked: UnavailableService): string =>
    `"${blocked.serviceName}" is not available from ${blocked.period.startDate} to ${blocked.period.endDate}`;
