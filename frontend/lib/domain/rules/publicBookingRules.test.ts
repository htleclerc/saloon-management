import { describe, it, expect } from 'vitest';
import { decideSelfService, depositOutcomeOnCancel, hoursUntil, statusAfterClientReschedule } from './publicBookingRules';

// Monday 2026-10-19 at 09:00 local time
const NOW = new Date(2026, 9, 19, 9, 0, 0);

describe('publicBookingRules', () => {
    describe('hoursUntil', () => {
        it('counts the hours between now and the appointment start', () => {
            expect(hoursUntil('2026-10-20', '09:00', NOW)).toBe(24);
            expect(hoursUntil('2026-10-19', '10:30', NOW)).toBe(1.5);
            expect(hoursUntil('2026-10-19', '08:00:00', NOW)).toBe(-1);
        });
    });

    describe('decideSelfService', () => {
        it('allows a confirmed appointment far enough in the future', () => {
            const d = decideSelfService({ date: '2026-10-21', time: '10:00', status: 'Confirmed' }, 24, NOW);
            expect(d.allowed).toBe(true);
            expect(d.hoursUntilStart).toBe(49);
        });

        it('refuses when the notice is shorter than the salon policy', () => {
            const d = decideSelfService({ date: '2026-10-19', time: '15:00', status: 'Pending' }, 24, NOW);
            expect(d).toMatchObject({ allowed: false, reason: 'tooLate' });
        });

        it('allows exactly at the notice limit', () => {
            const d = decideSelfService({ date: '2026-10-20', time: '09:00', status: 'Pending' }, 24, NOW);
            expect(d.allowed).toBe(true);
        });

        it('refuses a past or started appointment', () => {
            expect(decideSelfService({ date: '2026-10-19', time: '09:00', status: 'Confirmed' }, 0, NOW).reason).toBe('past');
            expect(decideSelfService({ date: '2026-10-18', time: '09:00', status: 'Confirmed' }, 0, NOW).reason).toBe('past');
        });

        it('refuses cancelled, started, finished or closed appointments', () => {
            for (const status of ['Cancelled', 'Started', 'Finished', 'Closed'] as const) {
                expect(decideSelfService({ date: '2026-10-25', time: '09:00', status }, 24, NOW).reason).toBe('status');
            }
        });

        it('treats a zero-hour policy as "until the appointment starts"', () => {
            expect(decideSelfService({ date: '2026-10-19', time: '09:05', status: 'Confirmed' }, 0, NOW).allowed).toBe(true);
        });
    });

    describe('statusAfterClientReschedule', () => {
        it('sends a confirmed appointment back to the salon for re-confirmation', () => {
            expect(statusAfterClientReschedule('Confirmed')).toBe('Rescheduled');
            expect(statusAfterClientReschedule('Pending')).toBe('Pending');
            expect(statusAfterClientReschedule('Rescheduled')).toBe('Rescheduled');
        });
    });

    describe('depositOutcomeOnCancel', () => {
        it('has nothing to do without a deposit', () => {
            expect(depositOutcomeOnCancel(undefined, 48, 24)).toBe('none');
            expect(depositOutcomeOnCancel('none', 48, 24)).toBe('none');
            expect(depositOutcomeOnCancel('refunded', 48, 24)).toBe('none');
        });

        it('drops a deposit that was never paid', () => {
            expect(depositOutcomeOnCancel('pending', 48, 24)).toBe('dropped');
        });

        it('refunds a paid deposit when the notice is respected, keeps it otherwise', () => {
            expect(depositOutcomeOnCancel('paid', 48, 24)).toBe('refundable');
            expect(depositOutcomeOnCancel('paid', 12, 24)).toBe('kept');
        });
    });
});
