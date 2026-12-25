import { describe, it, expect } from 'vitest';
import { PublicAvailabilityQuerySchema, PublicBookingRequestSchema } from './publicBooking.schemas';

const request = {
    serviceIds: [10],
    date: '2026-12-21',
    time: '09:30',
    client: { firstName: 'Marie', lastName: 'Dubois', phone: '+1 555 123 4567', email: '' },
};

describe('PublicBookingRequestSchema - reminders', () => {
    it('defaults to no text reminder and no language', () => {
        const parsed = PublicBookingRequestSchema.parse(request);
        expect(parsed.smsOptIn).toBe(false);
        expect(parsed.locale).toBeUndefined();
    });

    it('keeps the consent and the language of the booking page', () => {
        const parsed = PublicBookingRequestSchema.parse({ ...request, smsOptIn: true, locale: 'fr' });
        expect(parsed.smsOptIn).toBe(true);
        expect(parsed.locale).toBe('fr');
    });

    it('ignores an unknown language instead of refusing the booking', () => {
        const parsed = PublicBookingRequestSchema.parse({ ...request, locale: 'de' });
        expect(parsed.locale).toBeUndefined();
    });

    it('refuses a consent that is not a yes/no value', () => {
        expect(PublicBookingRequestSchema.safeParse({ ...request, smsOptIn: 'yes' }).success).toBe(false);
    });
});

describe('PublicAvailabilityQuerySchema - services of the selection', () => {
    const query = { date: '2026-12-21', duration: '120' };

    it('reads the selected services from a comma separated list', () => {
        expect(PublicAvailabilityQuerySchema.parse({ ...query, serviceIds: '10,11' }).serviceIds).toEqual([10, 11]);
    });

    it('defaults to no service', () => {
        expect(PublicAvailabilityQuerySchema.parse(query).serviceIds).toEqual([]);
    });

    it('refuses anything that is not a list of ids', () => {
        expect(PublicAvailabilityQuerySchema.safeParse({ ...query, serviceIds: '10;drop table' }).success).toBe(false);
    });
});
