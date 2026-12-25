/**
 * Appointment reminders - scheduled job (lot 4b)
 *
 * Finds the bookings whose reminder is due, marks each of them once (so two runs never
 * send the same reminder) and sends an e-mail and, when the client opted in and the salon
 * enabled it, a text message. Server side only, called by /api/cron/booking-reminders.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { BookingStatus, DepositStatus } from '@/types';
import {
    buildReminderSms,
    clampReminderHours,
    isReminderDue,
    reminderChannels,
    toReminderLocale,
    toSmsRecipient,
    MAX_REMINDER_HOURS,
    type ReminderLocale,
} from '@/lib/domain/rules/reminderRules';
import { addDaysIso } from '@/lib/domain/rules/serviceAvailabilityRules';
import { getPublicManagedBooking, getPublicSalon, type PublicSalonPayload } from './server';
import { loadSalonMailContext, sendBookingReminderEmail, type SalonMailContext } from './emails';
import { isEmailConfigured } from '@/lib/email/config';
import { isSmsConfigured, sendSms } from '@/lib/sms/service';

export interface ReminderBooking {
    id: number;
    salonId: number;
    date: string;
    time: string;
    status: BookingStatus;
    depositStatus: DepositStatus | null;
    manageToken: string | null;
    locale: ReminderLocale;
    smsOptIn: boolean;
    createdAt: string | null;
    clientEmail: string | null;
    clientPhone: string | null;
}

export interface ReminderSalon {
    id: number;
    slug: string;
    name: string;
    timeZone: string;
    hoursBefore: number;
    sendsEmails: boolean;
    sendsSms: boolean;
}

export interface ReminderRunResult {
    /** Upcoming bookings without a reminder that were looked at */
    checked: number;
    /** Bookings whose reminder was due at this run */
    due: number;
    emailed: number;
    texted: number;
    /** Due, but no channel available (no address, no SMS consent, salon setting off) */
    skipped: number;
    /** Due, but every channel failed: retried at the next run */
    failed: number;
}

export interface ReminderDeps {
    now: Date;
    loadBookings(): Promise<ReminderBooking[]>;
    loadSalon(salonId: number): Promise<ReminderSalon | null>;
    /** Mark the reminder as sent. False when another run already took this booking. */
    claim(bookingId: number): Promise<boolean>;
    /** Undo the mark after a total failure, so the next run tries again */
    release(bookingId: number): Promise<void>;
    sendEmail(booking: ReminderBooking, salon: ReminderSalon): Promise<boolean>;
    sendSms(booking: ReminderBooking, salon: ReminderSalon): Promise<boolean>;
    /** Audit trail entry on the booking */
    record?(booking: ReminderBooking, channels: { email: boolean; sms: boolean }): Promise<void>;
}

/** Core of the job, independent of the database and of the providers */
export async function processReminders(deps: ReminderDeps): Promise<ReminderRunResult> {
    const result: ReminderRunResult = { checked: 0, due: 0, emailed: 0, texted: 0, skipped: 0, failed: 0 };
    const bookings = await deps.loadBookings();
    result.checked = bookings.length;

    const salons = new Map<number, ReminderSalon | null>();
    for (const booking of bookings) {
        if (!salons.has(booking.salonId)) salons.set(booking.salonId, await deps.loadSalon(booking.salonId));
        const salon = salons.get(booking.salonId);
        if (!salon) continue;
        if (!isReminderDue(booking, deps.now, salon.hoursBefore, salon.timeZone)) continue;
        result.due++;

        const channels = reminderChannels({
            salonSendsEmails: salon.sendsEmails,
            salonSendsSms: salon.sendsSms,
            smsOptIn: booking.smsOptIn,
            email: booking.clientEmail,
            phone: booking.clientPhone,
        });
        if (!channels.email && !channels.sms) {
            result.skipped++;
            continue;
        }

        if (!(await deps.claim(booking.id))) continue;

        const sent = { email: false, sms: false };
        if (channels.email) sent.email = await deps.sendEmail(booking, salon).catch(() => false);
        if (channels.sms) sent.sms = await deps.sendSms(booking, salon).catch(() => false);

        if (!sent.email && !sent.sms) {
            result.failed++;
            await deps.release(booking.id);
            continue;
        }
        if (sent.email) result.emailed++;
        if (sent.sms) result.texted++;
        if (deps.record) await deps.record(booking, sent).catch(() => undefined);
    }
    return result;
}

interface ReminderBookingRow {
    id: number;
    salon_id: number;
    date: string;
    time: string;
    status: BookingStatus;
    deposit_status: DepositStatus | null;
    manage_token: string | null;
    locale: string | null;
    sms_opt_in: boolean | null;
    created_at: string | null;
    is_active: boolean | null;
    clients?: { email: string | null; phone: string | null } | { email: string | null; phone: string | null }[] | null;
}

const REMINDER_SELECT = 'id, salon_id, date, time, status, deposit_status, manage_token, locale, sms_opt_in, created_at, is_active, clients(email, phone)';

/** Bookings are read page by page, soonest first, so a busy platform never hides a due reminder */
const BOOKINGS_PAGE_SIZE = 500;
/** Safety net: beyond this, the rest is picked up by the next run */
const MAX_BOOKING_PAGES = 20;

export interface ReminderRunOptions {
    now?: Date;
    /** Public origin of the application, to build the self-service link (no trailing slash) */
    origin: string;
}

/** Run the job against the database with the configured e-mail and SMS providers */
export async function sendDueBookingReminders(admin: SupabaseClient, options: ReminderRunOptions): Promise<ReminderRunResult & { configured: boolean }> {
    const now = options.now ?? new Date();
    const empty: ReminderRunResult = { checked: 0, due: 0, emailed: 0, texted: 0, skipped: 0, failed: 0 };

    const payloads = new Map<number, PublicSalonPayload | null>();
    const mailContexts = new Map<number, SalonMailContext>();
    const defaultCountryCode = (process.env.SMS_DEFAULT_COUNTRY_CODE || '1').replace(/\D/g, '') || '1';
    const manageUrl = (salon: ReminderSalon, booking: ReminderBooking): string =>
        `${options.origin}/book/${salon.slug}/manage/${booking.manageToken}`;

    const mailContext = async (salonId: number): Promise<SalonMailContext> => {
        const known = mailContexts.get(salonId);
        if (known) return known;
        const loaded = await loadSalonMailContext(admin, salonId);
        mailContexts.set(salonId, loaded);
        return loaded;
    };

    /** Catalog of the salon, only needed to write an e-mail: loaded on first use */
    const salonPayload = async (salon: ReminderSalon): Promise<PublicSalonPayload | null> => {
        if (!payloads.has(salon.id)) payloads.set(salon.id, await getPublicSalon(admin, salon.slug, now));
        return payloads.get(salon.id) ?? null;
    };

    const result = await processReminders({
        now,

        async loadBookings() {
            // Bookings are stored in salon time: look one day around the widest reminder delay
            const today = now.toISOString().slice(0, 10);
            const rows: ReminderBookingRow[] = [];
            for (let page = 0; page < MAX_BOOKING_PAGES; page++) {
                const { data, error } = await admin
                    .from('bookings')
                    .select(REMINDER_SELECT)
                    .is('reminder_sent_at', null)
                    .in('status', ['Pending', 'Confirmed'])
                    .gte('date', addDaysIso(today, -1))
                    .lte('date', addDaysIso(today, Math.ceil(MAX_REMINDER_HOURS / 24) + 1))
                    .order('date')
                    .order('id')
                    .range(page * BOOKINGS_PAGE_SIZE, (page + 1) * BOOKINGS_PAGE_SIZE - 1);
                if (error) throw new Error(`Could not load bookings to remind: ${error.message}`);
                const batch = (data || []) as unknown as ReminderBookingRow[];
                rows.push(...batch);
                if (batch.length < BOOKINGS_PAGE_SIZE) break;
            }

            return rows
                .filter(row => row.is_active !== false)
                .map(row => {
                    const client = Array.isArray(row.clients) ? row.clients[0] : row.clients;
                    return {
                        id: row.id,
                        salonId: row.salon_id,
                        date: row.date,
                        time: String(row.time).slice(0, 5),
                        status: row.status,
                        depositStatus: row.deposit_status,
                        manageToken: row.manage_token,
                        locale: toReminderLocale(row.locale),
                        smsOptIn: row.sms_opt_in === true,
                        createdAt: row.created_at,
                        clientEmail: client?.email || null,
                        clientPhone: client?.phone || null,
                    };
                });
        },

        async loadSalon(salonId) {
            const { data: salon } = await admin.from('salons').select('id, slug, name, timezone, is_active').eq('id', salonId).maybeSingle();
            if (!salon || salon.is_active === false || !salon.slug) return null;

            const { data: settings } = await admin.from('salon_settings').select('*').eq('salon_id', salonId).maybeSingle();
            const ctx = await mailContext(salonId);
            const ownKey = ctx.config?.brevoApiKey;
            return {
                id: salonId,
                slug: salon.slug,
                name: salon.name,
                timeZone: salon.timezone || 'UTC',
                hoursBefore: clampReminderHours(settings?.reminder_hours_before),
                sendsEmails: ctx.enabled && (isEmailConfigured() || !!ownKey),
                sendsSms: settings?.send_sms_reminders === true && isSmsConfigured(ownKey),
            };
        },

        async claim(bookingId) {
            const { data, error } = await admin
                .from('bookings')
                .update({ reminder_sent_at: now.toISOString() })
                .eq('id', bookingId)
                .is('reminder_sent_at', null)
                .select('id');
            if (error) throw new Error(`Could not mark the reminder of booking ${bookingId}: ${error.message}`);
            return (data || []).length === 1;
        },

        async release(bookingId) {
            await admin.from('bookings').update({ reminder_sent_at: null }).eq('id', bookingId);
        },

        async sendEmail(booking, salon) {
            if (!booking.manageToken || !booking.clientEmail) return false;
            const payload = await salonPayload(salon);
            if (!payload) return false;
            const managed = await getPublicManagedBooking(admin, payload, booking.manageToken, now);
            return sendBookingReminderEmail({
                payload,
                ctx: await mailContext(salon.id),
                locale: booking.locale,
                booking: managed,
                clientEmail: booking.clientEmail,
                manageUrl: manageUrl(salon, booking),
            });
        },

        async sendSms(booking, salon) {
            const to = toSmsRecipient(booking.clientPhone, defaultCountryCode);
            if (!to) return false;
            const ctx = await mailContext(salon.id);
            const sent = await sendSms({
                to,
                senderName: salon.name,
                apiKey: ctx.config?.brevoApiKey,
                content: buildReminderSms({
                    salonName: salon.name,
                    date: booking.date,
                    time: booking.time,
                    locale: booking.locale,
                    manageUrl: booking.manageToken ? manageUrl(salon, booking) : undefined,
                }),
            });
            return sent.success;
        },

        async record(booking, channels) {
            const label = [channels.email ? 'e-mail' : '', channels.sms ? 'text message' : ''].filter(Boolean).join(' + ');
            await admin.from('interaction_history').insert([{
                salon_id: booking.salonId, entity_type: 'booking', entity_id: booking.id, user_code: 'SYSTEM',
                action: 'reminder_sent', comment: `Reminder sent by ${label}`,
            }]);
        },
    }).catch((error: unknown) => {
        console.error('[reminders] run failed:', error instanceof Error ? error.message : error);
        throw error;
    });

    return { ...empty, ...result, configured: isEmailConfigured() || isSmsConfigured() };
}
