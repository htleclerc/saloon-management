import { describe, it, expect } from 'vitest';
import {
    addDaysIso,
    currentAndUpcomingPeriods,
    describeUnavailability,
    findUnavailableServices,
    isServiceBookableOn,
    nextBookableDate,
    normalizeUnavailablePeriods,
    periodCoversDate,
    unavailabilityOn,
} from './serviceAvailabilityRules';

const spring = { startDate: '2027-03-01', endDate: '2027-04-14', reason: 'Season break' };
const summer = { startDate: '2027-07-10', endDate: '2027-07-20' };

describe('serviceAvailabilityRules', () => {
    describe('periodCoversDate', () => {
        it('includes both bounds', () => {
            expect(periodCoversDate(spring, '2027-03-01')).toBe(true);
            expect(periodCoversDate(spring, '2027-04-14')).toBe(true);
            expect(periodCoversDate(spring, '2027-02-28')).toBe(false);
            expect(periodCoversDate(spring, '2027-04-15')).toBe(false);
        });
    });

    describe('normalizeUnavailablePeriods', () => {
        it('returns an empty list for anything that is not an array', () => {
            expect(normalizeUnavailablePeriods(null)).toEqual([]);
            expect(normalizeUnavailablePeriods('2027-03-01')).toEqual([]);
            expect(normalizeUnavailablePeriods({ startDate: '2027-03-01' })).toEqual([]);
        });

        it('drops malformed or inverted periods and sorts the rest', () => {
            const cleaned = normalizeUnavailablePeriods([
                summer,
                { startDate: '2027-05-10', endDate: '2027-05-01' },
                { startDate: 'soon', endDate: '2027-05-01' },
                null,
                { ...spring, reason: '  Season break  ' },
            ]);
            expect(cleaned).toEqual([spring, summer]);
        });

        it('omits an empty reason', () => {
            expect(normalizeUnavailablePeriods([{ ...summer, reason: '   ' }])).toEqual([summer]);
        });
    });

    describe('unavailabilityOn / isServiceBookableOn', () => {
        it('finds the period closing a date', () => {
            expect(unavailabilityOn([spring, summer], '2027-07-15')).toEqual(summer);
            expect(unavailabilityOn([spring, summer], '2027-06-01')).toBeUndefined();
            expect(unavailabilityOn(undefined, '2027-06-01')).toBeUndefined();
        });

        it('a service without period is always bookable', () => {
            expect(isServiceBookableOn({}, '2027-03-10')).toBe(true);
            expect(isServiceBookableOn({ unavailablePeriods: [spring] }, '2027-03-10')).toBe(false);
            expect(isServiceBookableOn({ unavailablePeriods: [spring] }, '2027-04-15')).toBe(true);
        });
    });

    describe('findUnavailableServices', () => {
        const services = [
            { id: 1, name: 'Knotless - Medium', unavailablePeriods: [spring] },
            { id: 2, name: 'Cornrows' },
            { id: 3, name: 'Kids braids', unavailablePeriods: [summer] },
        ];

        it('lists only the services closed on the date', () => {
            const blocked = findUnavailableServices(services, '2027-03-15');
            expect(blocked).toEqual([{ serviceId: 1, serviceName: 'Knotless - Medium', period: spring }]);
            expect(findUnavailableServices(services, '2027-06-01')).toEqual([]);
        });

        it('describes the closure for error messages', () => {
            const [blocked] = findUnavailableServices(services, '2027-03-15');
            expect(describeUnavailability(blocked)).toBe('"Knotless - Medium" is not available from 2027-03-01 to 2027-04-14');
        });
    });

    describe('currentAndUpcomingPeriods', () => {
        it('hides the periods that are over', () => {
            expect(currentAndUpcomingPeriods([spring, summer], '2027-04-14')).toEqual([spring, summer]);
            expect(currentAndUpcomingPeriods([spring, summer], '2027-04-15')).toEqual([summer]);
            expect(currentAndUpcomingPeriods([spring, summer], '2027-08-01')).toEqual([]);
        });
    });

    describe('nextBookableDate', () => {
        it('returns the same date when the service is open', () => {
            expect(nextBookableDate([spring], '2027-02-01')).toBe('2027-02-01');
        });

        it('returns the day after the period', () => {
            expect(nextBookableDate([spring], '2027-03-20')).toBe('2027-04-15');
        });

        it('follows chained periods', () => {
            const chained = [spring, { startDate: '2027-04-15', endDate: '2027-04-30' }];
            expect(nextBookableDate(chained, '2027-03-20')).toBe('2027-05-01');
        });
    });

    describe('addDaysIso', () => {
        it('crosses month and year boundaries', () => {
            expect(addDaysIso('2027-02-28', 1)).toBe('2027-03-01');
            expect(addDaysIso('2027-12-31', 1)).toBe('2028-01-01');
            expect(addDaysIso('2028-02-28', 1)).toBe('2028-02-29');
        });
    });
});
