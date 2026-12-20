import { describe, it, expect } from 'vitest';
import { findServiceClosure, type PublicSalonPayload, type PublicService } from './server';

const service = (id: number, name: string, unavailablePeriods: PublicService['unavailablePeriods'] = []): PublicService => ({
    id, name, price: 100, duration: 60, addonIds: [], unavailablePeriods,
});

const payloadWith = (services: PublicService[]): PublicSalonPayload => ({
    salon: { id: 1, name: 'Adorable Braids', slug: 'adorable-braids', currency: 'USD' },
    settings: { allowOnlineBooking: true, bookingSlotDuration: 30, bookingAdvanceDays: 60, depositType: 'none', depositValue: 0, bookingTerms: [], openingHours: [] },
    categories: [],
    services,
    addons: [],
    workers: [],
} as unknown as PublicSalonPayload);

describe('findServiceClosure (RG-B14)', () => {
    const locs = service(2, 'Locs retwist', [{ startDate: '2026-11-01', endDate: '2026-11-14' }]);
    const knotless = service(1, 'Knotless - Medium');
    const kids = service(3, 'Kids braids', [{ startDate: '2026-11-15', endDate: '2026-11-20' }]);

    it('returns nothing when the selected services are open on the date', () => {
        expect(findServiceClosure(payloadWith([knotless, locs]), [1], '2026-11-05')).toBeUndefined();
        expect(findServiceClosure(payloadWith([knotless, locs]), [1, 2], '2026-10-31')).toBeUndefined();
    });

    it('returns the closed service and the first date it reopens', () => {
        expect(findServiceClosure(payloadWith([knotless, locs]), [1, 2], '2026-11-05')).toEqual({
            serviceId: 2, serviceName: 'Locs retwist', startDate: '2026-11-01', endDate: '2026-11-14', nextDate: '2026-11-15',
        });
    });

    it('skips back-to-back closures of the other selected services to find a date open for all', () => {
        const closure = findServiceClosure(payloadWith([locs, kids]), [2, 3], '2026-11-10');
        expect(closure?.serviceName).toBe('Locs retwist');
        expect(closure?.nextDate).toBe('2026-11-21');
    });

    it('ignores closures of services that are not in the selection', () => {
        expect(findServiceClosure(payloadWith([knotless, locs, kids]), [1, 3], '2026-11-05')).toBeUndefined();
    });
});
