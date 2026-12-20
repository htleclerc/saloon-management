import { NextResponse, type NextRequest } from 'next/server';
import { createHash, timingSafeEqual } from 'crypto';
import { createSupabaseAdmin } from '@/lib/supabase/admin';
import { sendDueBookingReminders } from '@/lib/public-booking/reminders';

export const dynamic = 'force-dynamic';
/** A run sends one message at a time: leave it the time to go through a busy day */
export const maxDuration = 60;

/** Constant-time comparison of two secrets of any length */
const sameSecret = (a: string, b: string): boolean =>
    timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());

/**
 * GET|POST /api/cron/booking-reminders
 *
 * Sends the appointment reminders that are due (e-mail, and text message for clients who
 * opted in). Meant to be called every hour by a scheduler with
 * "Authorization: Bearer <CRON_SECRET>". Each booking is reminded once, whatever the cadence.
 */
async function handle(request: NextRequest) {
    const secret = process.env.CRON_SECRET;
    if (!secret) {
        return NextResponse.json({ error: 'Reminders are not configured (CRON_SECRET is missing)' }, { status: 503 });
    }
    if (!sameSecret(request.headers.get('authorization') || '', `Bearer ${secret}`)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        // Links of the reminders: the public address of the app, else the address the scheduler called
        const origin = (process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin).replace(/\/+$/, '');
        const result = await sendDueBookingReminders(createSupabaseAdmin(), { origin });
        return NextResponse.json(result);
    } catch (error) {
        console.error('Booking reminders failed:', error instanceof Error ? error.message : error);
        return NextResponse.json({ error: 'Reminders could not be processed' }, { status: 500 });
    }
}

export const GET = handle;
export const POST = handle;
