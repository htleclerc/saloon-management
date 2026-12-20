// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

const getPublicSalon = vi.fn();
const getPublicManagedBooking = vi.fn();
const loadSalonMailContext = vi.fn();
const sendBookingReminderEmail = vi.fn();
const sendSms = vi.fn();
const isSmsConfigured = vi.fn();
const isEmailConfigured = vi.fn();

vi.mock('./server', () => ({
    getPublicSalon: (...args: unknown[]) => getPublicSalon(...args),
    getPublicManagedBooking: (...args: unknown[]) => getPublicManagedBooking(...args),
}));
vi.mock('./emails', () => ({
    loadSalonMailContext: (...args: unknown[]) => loadSalonMailContext(...args),
    sendBookingReminderEmail: (...args: unknown[]) => sendBookingReminderEmail(...args),
}));
vi.mock('@/lib/sms/service', () => ({
    sendSms: (...args: unknown[]) => sendSms(...args),
    isSmsConfigured: (...args: unknown[]) => isSmsConfigured(...args),
}));
vi.mock('@/lib/email/config', () => ({
    isEmailConfigured: () => isEmailConfigured(),
}));

import { sendDueBookingReminders } from './reminders';

type Row = Record<string, unknown>;
interface Call {
    table: string;
    op: 'select' | 'update' | 'insert';
    payload?: unknown;
    filters: unknown[][];
}

/**
 * Small in-memory stand-in for the Supabase client: applies the filters of the query to the
 * rows of the table and really writes the updates, so a second run sees what the first did.
 */
function fakeDatabase(tables: Record<string, Row[]>, failing: Record<string, string> = {}) {
    const calls: Call[] = [];
    const from = (table: string) => {
        const call: Call = { table, op: 'select', filters: [] };
        calls.push(call);
        let rows = tables[table] ?? [];
        const keep = (name: string, args: unknown[], test: (row: Row) => boolean) => {
            call.filters.push([name, ...args]);
            rows = rows.filter(test);
            return builder;
        };
        const settle = () => {
            if (failing[table]) return { data: null, error: { message: failing[table] } };
            if (call.op === 'update') rows.forEach(row => Object.assign(row, call.payload as Row));
            return { data: rows, error: null };
        };
        const builder = {
            select: () => builder,
            update: (payload: Row) => { call.op = 'update'; call.payload = payload; return builder; },
            insert: (payload: Row[]) => {
                call.op = 'insert';
                call.payload = payload;
                (tables[table] ??= []).push(...payload);
                return Promise.resolve({ data: null, error: null });
            },
            eq: (column: string, value: unknown) => keep('eq', [column, value], row => row[column] === value),
            is: (column: string, value: unknown) => keep('is', [column, value], row => (row[column] ?? null) === value),
            in: (column: string, values: unknown[]) => keep('in', [column, values], row => values.includes(row[column])),
            gte: (column: string, value: string) => keep('gte', [column, value], row => String(row[column]) >= value),
            lte: (column: string, value: string) => keep('lte', [column, value], row => String(row[column]) <= value),
            order: () => builder,
            range: (start: number, end: number) => {
                call.filters.push(['range', start, end]);
                rows = rows.slice(start, end + 1);
                return builder;
            },
            maybeSingle: () => Promise.resolve({ data: settle().data?.[0] ?? null, error: null }),
            then: <T>(resolve: (value: ReturnType<typeof settle>) => T) => Promise.resolve(settle()).then(resolve),
        };
        return builder;
    };
    return { admin: { from } as unknown as SupabaseClient, calls, tables };
}

// Houston salon, it is 2026-10-20 10:00 local time
const now = new Date('2026-10-20T15:00:00Z');
const origin = 'https://salon.example';

const bookingRow = (overrides: Row = {}): Row => ({
    id: 77, salon_id: 1, date: '2026-10-21', time: '09:00:00', status: 'Confirmed', deposit_status: 'paid',
    manage_token: 'tok-77', locale: 'fr', sms_opt_in: true, created_at: '2026-10-10T12:00:00Z', is_active: true,
    reminder_sent_at: null, clients: { email: 'marie@example.com', phone: '(555) 123-4567' },
    ...overrides,
});

const database = (bookings: Row[], settings: Row = {}, failing: Record<string, string> = {}) => fakeDatabase({
    bookings,
    salons: [{ id: 1, slug: 'adorable-braids', name: 'Adorable Braids', timezone: 'America/Chicago', is_active: true }],
    salon_settings: [{ salon_id: 1, send_sms_reminders: true, reminder_hours_before: 24, ...settings }],
    interaction_history: [],
}, failing);

describe('sendDueBookingReminders', () => {
    const payload = { salon: { id: 1, slug: 'adorable-braids' } };
    const managed = { id: 77 };

    beforeEach(() => {
        getPublicSalon.mockReset().mockResolvedValue(payload);
        getPublicManagedBooking.mockReset().mockResolvedValue(managed);
        loadSalonMailContext.mockReset().mockResolvedValue({ enabled: true });
        sendBookingReminderEmail.mockReset().mockResolvedValue(true);
        sendSms.mockReset().mockResolvedValue({ success: true, messageId: '1' });
        isSmsConfigured.mockReset().mockReturnValue(true);
        isEmailConfigured.mockReset().mockReturnValue(true);
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        vi.restoreAllMocks();
    });

    it('reminds tomorrow morning\'s appointment by e-mail and text message, in the client\'s language', async () => {
        const db = database([bookingRow()]);

        const result = await sendDueBookingReminders(db.admin, { now, origin });

        expect(result).toEqual({ checked: 1, due: 1, emailed: 1, texted: 1, skipped: 0, failed: 0, configured: true });

        expect(sendBookingReminderEmail).toHaveBeenCalledTimes(1);
        expect(sendBookingReminderEmail).toHaveBeenCalledWith(expect.objectContaining({
            payload, booking: managed, locale: 'fr', clientEmail: 'marie@example.com',
            manageUrl: 'https://salon.example/book/adorable-braids/manage/tok-77',
        }));

        expect(sendSms).toHaveBeenCalledTimes(1);
        const sms = sendSms.mock.calls[0][0] as { to: string; content: string; senderName: string };
        expect(sms.to).toBe('15551234567');
        expect(sms.senderName).toBe('Adorable Braids');
        expect(sms.content).toContain('Adorable Braids');
        expect(sms.content).toContain('https://salon.example/book/adorable-braids/manage/tok-77');

        // Marked as sent, with a trace on the booking
        expect(db.tables.bookings[0].reminder_sent_at).toBe(now.toISOString());
        expect(db.tables.interaction_history).toEqual([
            expect.objectContaining({ salon_id: 1, entity_type: 'booking', entity_id: 77, action: 'reminder_sent', comment: 'Reminder sent by e-mail + text message' }),
        ]);
    });

    it('only reads upcoming bookings that were not reminded yet', async () => {
        const db = database([bookingRow()]);

        await sendDueBookingReminders(db.admin, { now, origin });

        const read = db.calls.find(call => call.table === 'bookings' && call.op === 'select');
        expect(read?.filters).toEqual([
            ['is', 'reminder_sent_at', null],
            ['in', 'status', ['Pending', 'Confirmed']],
            ['gte', 'date', '2026-10-19'],
            ['lte', 'date', '2026-10-28'],
            ['range', 0, 499],
        ]);
    });

    it('sends nothing more at the next run', async () => {
        const db = database([bookingRow()]);
        await sendDueBookingReminders(db.admin, { now, origin });

        const second = await sendDueBookingReminders(db.admin, { now: new Date('2026-10-20T16:00:00Z'), origin });

        expect(second).toMatchObject({ checked: 0, due: 0, emailed: 0, texted: 0 });
        expect(sendBookingReminderEmail).toHaveBeenCalledTimes(1);
        expect(sendSms).toHaveBeenCalledTimes(1);
    });

    it('leaves the booking to the next run when nothing could be sent', async () => {
        sendBookingReminderEmail.mockResolvedValue(false);
        sendSms.mockResolvedValue({ success: false, error: 'provider down' });
        const db = database([bookingRow()]);

        const result = await sendDueBookingReminders(db.admin, { now, origin });

        expect(result).toMatchObject({ due: 1, emailed: 0, texted: 0, failed: 1 });
        expect(db.tables.bookings[0].reminder_sent_at).toBeNull();
        expect(db.tables.interaction_history).toEqual([]);
    });

    it('follows the salon settings: no text message when switched off, delay of 48 hours', async () => {
        // In two days at 09:00: 47 hours away, due only with the longer delay
        const db = database([bookingRow({ date: '2026-10-22' })], { send_sms_reminders: false, reminder_hours_before: 48 });

        const result = await sendDueBookingReminders(db.admin, { now, origin });

        expect(result).toMatchObject({ due: 1, emailed: 1, texted: 0 });
        expect(sendSms).not.toHaveBeenCalled();
        expect(db.tables.interaction_history[0].comment).toBe('Reminder sent by e-mail');
    });

    it('does not e-mail a salon that switched its client e-mails off', async () => {
        loadSalonMailContext.mockResolvedValue({ enabled: false });
        const db = database([bookingRow({ sms_opt_in: false })]);

        const result = await sendDueBookingReminders(db.admin, { now, origin });

        expect(result).toMatchObject({ due: 1, emailed: 0, texted: 0, skipped: 1 });
        expect(sendBookingReminderEmail).not.toHaveBeenCalled();
        expect(db.tables.bookings[0].reminder_sent_at).toBeNull();
    });

    it('reads the phone numbers with the default country code of the platform', async () => {
        vi.stubEnv('SMS_DEFAULT_COUNTRY_CODE', '33');
        const db = database([bookingRow({ clients: { email: null, phone: '06 12 34 56 78' } })]);

        await sendDueBookingReminders(db.admin, { now, origin });

        expect((sendSms.mock.calls[0][0] as { to: string }).to).toBe('33612345678');
    });

    it('does not load the catalog of a salon that has nothing to send', async () => {
        const db = database([bookingRow({ date: '2026-10-25' })]);

        const result = await sendDueBookingReminders(db.admin, { now, origin });

        expect(result).toMatchObject({ checked: 1, due: 0 });
        expect(getPublicSalon).not.toHaveBeenCalled();
    });

    it('reads every page of a busy week', async () => {
        const far = Array.from({ length: 501 }, (_, index) => bookingRow({ id: 1000 + index, date: '2026-10-26', manage_token: `tok-${index}` }));
        const db = database([...far, bookingRow({ date: '2026-10-27' })]);

        const result = await sendDueBookingReminders(db.admin, { now, origin });

        expect(result.checked).toBe(502);
        const ranges = db.calls
            .filter(call => call.table === 'bookings' && call.op === 'select')
            .map(call => call.filters.find(filter => filter[0] === 'range'));
        expect(ranges).toEqual([['range', 0, 499], ['range', 500, 999]]);
    });

    it('ignores bookings moved to the bin', async () => {
        const db = database([bookingRow({ is_active: false })]);

        const result = await sendDueBookingReminders(db.admin, { now, origin });

        expect(result).toMatchObject({ checked: 0, due: 0 });
    });

    it('fails loudly when the bookings cannot be read (migration not applied)', async () => {
        const db = database([bookingRow()], {}, { bookings: 'column bookings.reminder_sent_at does not exist' });

        await expect(sendDueBookingReminders(db.admin, { now, origin }))
            .rejects.toThrow('Could not load bookings to remind: column bookings.reminder_sent_at does not exist');
        expect(sendBookingReminderEmail).not.toHaveBeenCalled();
    });
});
