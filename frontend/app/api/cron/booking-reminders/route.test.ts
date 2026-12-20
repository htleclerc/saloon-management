// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const sendDueBookingReminders = vi.fn();
const createSupabaseAdmin = vi.fn(() => ({ admin: true }));

vi.mock('@/lib/public-booking/reminders', () => ({
    sendDueBookingReminders: (...args: unknown[]) => sendDueBookingReminders(...args),
}));
vi.mock('@/lib/supabase/admin', () => ({
    createSupabaseAdmin: () => createSupabaseAdmin(),
}));

import { GET, POST } from './route';

const ENDPOINT = 'https://salon.example/api/cron/booking-reminders';
const SECRET = 'test-cron-secret';
const RESULT = { checked: 3, due: 1, emailed: 1, texted: 0, skipped: 0, failed: 0, configured: true };

const call = (authorization?: string, method: 'GET' | 'POST' = 'GET') => {
    const request = new NextRequest(ENDPOINT, { method, headers: authorization ? { authorization } : {} });
    return method === 'GET' ? GET(request) : POST(request);
};

describe('booking reminders endpoint', () => {
    beforeEach(() => {
        vi.stubEnv('CRON_SECRET', SECRET);
        vi.stubEnv('NEXT_PUBLIC_APP_URL', '');
        sendDueBookingReminders.mockReset().mockResolvedValue(RESULT);
        createSupabaseAdmin.mockClear();
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        vi.restoreAllMocks();
    });

    it('stays closed while no secret is configured', async () => {
        vi.stubEnv('CRON_SECRET', '');

        const response = await call(`Bearer ${SECRET}`);

        expect(response.status).toBe(503);
        expect(sendDueBookingReminders).not.toHaveBeenCalled();
        expect(createSupabaseAdmin).not.toHaveBeenCalled();
    });

    it.each([
        ['no header', undefined],
        ['a wrong secret', 'Bearer not-the-secret'],
        ['the secret without the Bearer scheme', SECRET],
        ['a secret that only starts the same', `Bearer ${SECRET}-and-more`],
    ])('refuses %s', async (_label, authorization) => {
        const response = await call(authorization);

        expect(response.status).toBe(401);
        expect(sendDueBookingReminders).not.toHaveBeenCalled();
        expect(createSupabaseAdmin).not.toHaveBeenCalled();
    });

    it('sends the reminders and reports the run with the right secret', async () => {
        const response = await call(`Bearer ${SECRET}`);

        expect(response.status).toBe(200);
        expect(await response.json()).toEqual(RESULT);
        expect(sendDueBookingReminders).toHaveBeenCalledTimes(1);
        expect(sendDueBookingReminders).toHaveBeenCalledWith({ admin: true }, { origin: 'https://salon.example' });
    });

    it('accepts POST as well, for schedulers that cannot send a GET', async () => {
        const response = await call(`Bearer ${SECRET}`, 'POST');

        expect(response.status).toBe(200);
        expect(sendDueBookingReminders).toHaveBeenCalledTimes(1);
    });

    it('builds the client links from NEXT_PUBLIC_APP_URL when it is set', async () => {
        vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://book.salon.example/');

        await call(`Bearer ${SECRET}`);

        expect(sendDueBookingReminders).toHaveBeenCalledWith({ admin: true }, { origin: 'https://book.salon.example' });
    });

    it('answers a plain error and no detail when the run breaks', async () => {
        sendDueBookingReminders.mockRejectedValue(new Error('relation "bookings" is unreachable'));

        const response = await call(`Bearer ${SECRET}`);

        expect(response.status).toBe(500);
        expect(await response.json()).toEqual({ error: 'Reminders could not be processed' });
    });
});
