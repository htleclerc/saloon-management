import { describe, it, expect, vi, beforeEach } from 'vitest';
import { processReminders, type ReminderBooking, type ReminderDeps, type ReminderSalon } from './reminders';

// Houston salon, it is 2026-10-20 10:00 local time
const now = new Date('2026-10-20T15:00:00Z');

const salon: ReminderSalon = { id: 1, slug: 'adorable-braids', name: 'Adorable Braids', timeZone: 'America/Chicago', hoursBefore: 24, sendsEmails: true, sendsSms: true };

const booking = (overrides: Partial<ReminderBooking> = {}): ReminderBooking => ({
    id: 77, salonId: 1, date: '2026-10-21', time: '09:00', status: 'Confirmed', depositStatus: 'paid',
    manageToken: 'tok-77', locale: 'en', smsOptIn: true, createdAt: '2026-10-10T12:00:00Z',
    clientEmail: 'marie@example.com', clientPhone: '+1 555 123 4567',
    ...overrides,
});

describe('processReminders', () => {
    let deps: ReminderDeps & { [K in 'loadBookings' | 'loadSalon' | 'claim' | 'release' | 'sendEmail' | 'sendSms' | 'record']: ReturnType<typeof vi.fn> };

    beforeEach(() => {
        deps = {
            now,
            loadBookings: vi.fn().mockResolvedValue([booking()]),
            loadSalon: vi.fn().mockResolvedValue(salon),
            claim: vi.fn().mockResolvedValue(true),
            release: vi.fn().mockResolvedValue(undefined),
            sendEmail: vi.fn().mockResolvedValue(true),
            sendSms: vi.fn().mockResolvedValue(true),
            record: vi.fn().mockResolvedValue(undefined),
        };
    });

    it('sends the e-mail and the text message of a due appointment, once', async () => {
        const result = await processReminders(deps);

        expect(result).toEqual({ checked: 1, due: 1, emailed: 1, texted: 1, skipped: 0, failed: 0 });
        expect(deps.claim).toHaveBeenCalledWith(77);
        expect(deps.sendEmail).toHaveBeenCalledTimes(1);
        expect(deps.sendSms).toHaveBeenCalledTimes(1);
        expect(deps.record).toHaveBeenCalledWith(expect.objectContaining({ id: 77 }), { email: true, sms: true });
        expect(deps.release).not.toHaveBeenCalled();
    });

    it('leaves appointments that are too far, cancelled or already reminded', async () => {
        deps.loadBookings.mockResolvedValue([
            booking({ id: 1, date: '2026-10-25' }),
            booking({ id: 2, status: 'Cancelled' }),
            booking({ id: 3, status: 'Pending', depositStatus: 'pending' }),
        ]);
        const result = await processReminders(deps);

        expect(result).toEqual({ checked: 3, due: 0, emailed: 0, texted: 0, skipped: 0, failed: 0 });
        expect(deps.claim).not.toHaveBeenCalled();
    });

    it('does not text a client who did not opt in', async () => {
        deps.loadBookings.mockResolvedValue([booking({ smsOptIn: false })]);
        const result = await processReminders(deps);

        expect(result.emailed).toBe(1);
        expect(result.texted).toBe(0);
        expect(deps.sendSms).not.toHaveBeenCalled();
    });

    it('does not text when the salon switched text reminders off', async () => {
        deps.loadSalon.mockResolvedValue({ ...salon, sendsSms: false });
        const result = await processReminders(deps);

        expect(result.texted).toBe(0);
        expect(deps.sendSms).not.toHaveBeenCalled();
    });

    it('skips a booking with no usable channel without marking it', async () => {
        deps.loadBookings.mockResolvedValue([booking({ clientEmail: null, smsOptIn: false })]);
        const result = await processReminders(deps);

        expect(result).toEqual({ checked: 1, due: 1, emailed: 0, texted: 0, skipped: 1, failed: 0 });
        expect(deps.claim).not.toHaveBeenCalled();
    });

    it('does nothing when another run already took the booking', async () => {
        deps.claim.mockResolvedValue(false);
        const result = await processReminders(deps);

        expect(result.emailed).toBe(0);
        expect(deps.sendEmail).not.toHaveBeenCalled();
        expect(deps.sendSms).not.toHaveBeenCalled();
    });

    it('keeps the reminder as sent when one of the two channels worked', async () => {
        deps.sendSms.mockRejectedValue(new Error('provider down'));
        const result = await processReminders(deps);

        expect(result).toEqual({ checked: 1, due: 1, emailed: 1, texted: 0, skipped: 0, failed: 0 });
        expect(deps.release).not.toHaveBeenCalled();
        expect(deps.record).toHaveBeenCalledWith(expect.anything(), { email: true, sms: false });
    });

    it('frees the booking for the next run when every channel failed', async () => {
        deps.sendEmail.mockResolvedValue(false);
        deps.sendSms.mockRejectedValue(new Error('provider down'));
        const result = await processReminders(deps);

        expect(result).toEqual({ checked: 1, due: 1, emailed: 0, texted: 0, skipped: 0, failed: 1 });
        expect(deps.release).toHaveBeenCalledWith(77);
        expect(deps.record).not.toHaveBeenCalled();
    });

    it('loads each salon once and ignores bookings of an inactive salon', async () => {
        deps.loadBookings.mockResolvedValue([booking({ id: 1 }), booking({ id: 2 }), booking({ id: 3, salonId: 9 })]);
        deps.loadSalon.mockImplementation(async (id: number) => (id === 1 ? salon : null));
        const result = await processReminders(deps);

        expect(deps.loadSalon).toHaveBeenCalledTimes(2);
        expect(result.due).toBe(2);
        expect(result.emailed).toBe(2);
    });

    it('follows the delay chosen by the salon (48 h)', async () => {
        deps.loadBookings.mockResolvedValue([booking({ date: '2026-10-22', time: '09:00' })]);
        expect((await processReminders(deps)).due).toBe(0);

        deps.loadSalon.mockResolvedValue({ ...salon, hoursBefore: 48 });
        expect((await processReminders(deps)).due).toBe(1);
    });
});
