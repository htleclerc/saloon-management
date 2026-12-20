import { describe, it, expect } from 'vitest';
import {
    buildReminderSms,
    clampReminderHours,
    formatReminderDate,
    isReminderDue,
    minutesBetween,
    needsUnicodeSms,
    reminderChannels,
    salonLocalDateTime,
    smsSenderFromName,
    toReminderLocale,
    toSmsRecipient,
} from './reminderRules';

describe('reminderRules', () => {
    describe('clampReminderHours', () => {
        it('keeps a value between 1 hour and 7 days', () => {
            expect(clampReminderHours(48)).toBe(48);
            expect(clampReminderHours(500)).toBe(168);
            expect(clampReminderHours(0.4)).toBe(24);
        });

        it('falls back to 24 hours for a missing or invalid value', () => {
            expect(clampReminderHours(undefined)).toBe(24);
            expect(clampReminderHours('abc')).toBe(24);
            expect(clampReminderHours(-3)).toBe(24);
        });
    });

    describe('salonLocalDateTime', () => {
        it('reads the wall clock of the salon time zone', () => {
            // 2026-10-20 15:30 UTC is 10:30 in Houston (CDT, UTC-5)
            const now = new Date('2026-10-20T15:30:00Z');
            expect(salonLocalDateTime(now, 'America/Chicago')).toEqual({ date: '2026-10-20', time: '10:30' });
            expect(salonLocalDateTime(now, 'UTC')).toEqual({ date: '2026-10-20', time: '15:30' });
        });

        it('changes day when the salon is still on the previous evening', () => {
            const now = new Date('2026-10-21T02:15:00Z');
            expect(salonLocalDateTime(now, 'America/Chicago')).toEqual({ date: '2026-10-20', time: '21:15' });
        });

        it('falls back to UTC for an unknown time zone', () => {
            expect(salonLocalDateTime(new Date('2026-10-20T15:30:00Z'), 'Mars/Olympus')).toEqual({ date: '2026-10-20', time: '15:30' });
        });
    });

    it('counts the minutes between two wall-clock values, across days', () => {
        expect(minutesBetween({ date: '2026-10-20', time: '10:30' }, { date: '2026-10-20', time: '12:00' })).toBe(90);
        expect(minutesBetween({ date: '2026-10-20', time: '22:00' }, { date: '2026-10-21', time: '09:00' })).toBe(660);
        expect(minutesBetween({ date: '2026-10-21', time: '09:00' }, { date: '2026-10-20', time: '09:00' })).toBe(-1440);
    });

    describe('isReminderDue', () => {
        // Houston salon, it is 2026-10-20 10:00 local
        const now = new Date('2026-10-20T15:00:00Z');
        const zone = 'America/Chicago';
        const booking = { date: '2026-10-21', time: '09:00', status: 'Confirmed' as const, depositStatus: 'paid' as const, createdAt: '2026-10-10T12:00:00Z' };

        it('is due for a confirmed appointment starting within the delay (23 h ahead, 24 h delay)', () => {
            expect(isReminderDue(booking, now, 24, zone)).toBe(true);
        });

        it('waits when the appointment is further than the delay', () => {
            expect(isReminderDue({ ...booking, date: '2026-10-22' }, now, 24, zone)).toBe(false);
            expect(isReminderDue({ ...booking, date: '2026-10-22' }, now, 48, zone)).toBe(true);
        });

        it('is never sent twice', () => {
            expect(isReminderDue({ ...booking, reminderSentAt: '2026-10-20T14:00:00Z' }, now, 24, zone)).toBe(false);
        });

        it('is not sent for an appointment starting within the hour or already past', () => {
            expect(isReminderDue({ ...booking, date: '2026-10-20', time: '10:30' }, now, 24, zone)).toBe(false);
            expect(isReminderDue({ ...booking, date: '2026-10-20', time: '08:00' }, now, 24, zone)).toBe(false);
            expect(isReminderDue({ ...booking, date: '2026-10-20', time: '11:00' }, now, 24, zone)).toBe(true);
        });

        it('uses the salon time zone, not the server clock', () => {
            // 09:00 on the 21st is 23 h away in Houston but only 18 h away for a UTC salon
            const late = { ...booking, date: '2026-10-21', time: '15:30' };
            expect(isReminderDue(late, now, 24, 'UTC')).toBe(false);
            expect(isReminderDue(late, now, 24, zone)).toBe(false);
            expect(isReminderDue({ ...booking, time: '14:30' }, now, 24, 'UTC')).toBe(true);
            expect(isReminderDue({ ...booking, time: '14:30' }, now, 24, zone)).toBe(false);
        });

        it('skips cancelled, finished and unconfirmed-deposit bookings', () => {
            expect(isReminderDue({ ...booking, status: 'Cancelled' }, now, 24, zone)).toBe(false);
            expect(isReminderDue({ ...booking, status: 'Finished' }, now, 24, zone)).toBe(false);
            expect(isReminderDue({ ...booking, status: 'Pending', depositStatus: 'pending' }, now, 24, zone)).toBe(false);
            expect(isReminderDue({ ...booking, status: 'Pending', depositStatus: 'none' }, now, 24, zone)).toBe(true);
        });

        it('does not remind a client who booked less than an hour ago', () => {
            expect(isReminderDue({ ...booking, createdAt: '2026-10-20T14:30:00Z' }, now, 24, zone)).toBe(false);
            expect(isReminderDue({ ...booking, createdAt: '2026-10-20T13:30:00Z' }, now, 24, zone)).toBe(true);
        });
    });

    describe('toSmsRecipient', () => {
        it('keeps an international number, digits only', () => {
            expect(toSmsRecipient('+1 (555) 123-4567')).toBe('15551234567');
            expect(toSmsRecipient('+33 6 89 96 54 33')).toBe('33689965433');
            expect(toSmsRecipient('0033 6 89 96 54 33')).toBe('33689965433');
        });

        it('reads a number without country code as a US number by default', () => {
            expect(toSmsRecipient('555 123 4567')).toBe('15551234567');
            expect(toSmsRecipient('1 555 123 4567')).toBe('15551234567');
        });

        it('applies another default country code when given', () => {
            expect(toSmsRecipient('06 89 96 54 33', '33')).toBe('33689965433');
        });

        it('refuses a number that cannot be dialled', () => {
            expect(toSmsRecipient('12345')).toBeNull();
            expect(toSmsRecipient('')).toBeNull();
            expect(toSmsRecipient(null)).toBeNull();
            expect(toSmsRecipient('+1234567890123456789')).toBeNull();
        });
    });

    describe('reminderChannels', () => {
        const base = { salonSendsEmails: true, salonSendsSms: true, smsOptIn: true, email: 'marie@example.com', phone: '+1 555 123 4567' };

        it('uses both channels when the salon and the client agree', () => {
            expect(reminderChannels(base)).toEqual({ email: true, sms: true });
        });

        it('never texts a client who did not opt in', () => {
            expect(reminderChannels({ ...base, smsOptIn: false })).toEqual({ email: true, sms: false });
        });

        it('respects the salon settings', () => {
            expect(reminderChannels({ ...base, salonSendsSms: false })).toEqual({ email: true, sms: false });
            expect(reminderChannels({ ...base, salonSendsEmails: false })).toEqual({ email: false, sms: true });
        });

        it('needs an address or a dialable number', () => {
            expect(reminderChannels({ ...base, email: '', phone: '123' })).toEqual({ email: false, sms: false });
        });
    });

    describe('reminder text', () => {
        const input = { salonName: 'Adorable Braids', date: '2026-12-21', time: '09:30:00', manageUrl: 'https://book.example.com/m/abc' };

        it('is written in the language of the booking', () => {
            expect(buildReminderSms({ ...input, locale: 'en' })).toBe('Adorable Braids: reminder of your appointment on 12/21/2026 at 09:30. Change or cancel: https://book.example.com/m/abc');
            expect(buildReminderSms({ ...input, locale: 'fr' })).toBe('Adorable Braids : rappel de votre rendez-vous le 21/12/2026 à 09:30. Modifier ou annuler : https://book.example.com/m/abc');
            expect(buildReminderSms({ ...input, locale: 'es' })).toBe('Adorable Braids: recordatorio de tu cita el 21/12/2026 a las 09:30. Cambiar o cancelar: https://book.example.com/m/abc');
        });

        it('fits in one message without the link', () => {
            const text = buildReminderSms({ ...input, manageUrl: undefined, locale: 'fr' });
            expect(text).toBe('Adorable Braids : rappel de votre rendez-vous le 21/12/2026 à 09:30.');
            expect(text.length).toBeLessThanOrEqual(160);
        });

        it('stays in the plain SMS alphabet for the three languages', () => {
            for (const locale of ['en', 'fr', 'es'] as const) {
                expect(needsUnicodeSms(buildReminderSms({ ...input, locale }))).toBe(false);
            }
            expect(needsUnicodeSms('Rendez-vous chez Tresses & Cœur')).toBe(true);
        });

        it('formats the date for each language and leaves an unexpected value untouched', () => {
            expect(formatReminderDate('2026-01-05', 'en')).toBe('01/05/2026');
            expect(formatReminderDate('2026-01-05', 'fr')).toBe('05/01/2026');
            expect(formatReminderDate('tomorrow', 'en')).toBe('tomorrow');
        });
    });

    it('builds a sender name the provider accepts', () => {
        expect(smsSenderFromName('Adorable Braids')).toBe('AdorableBra');
        expect(smsSenderFromName('Élégance & Co')).toBe('EleganceCo');
        expect(smsSenderFromName('**')).toBe('Salon');
    });

    it('reads the booking language, English by default', () => {
        expect(toReminderLocale('fr')).toBe('fr');
        expect(toReminderLocale('es')).toBe('es');
        expect(toReminderLocale('de')).toBe('en');
        expect(toReminderLocale(undefined)).toBe('en');
    });
});
