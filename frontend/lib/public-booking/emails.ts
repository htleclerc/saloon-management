/**
 * E-mails sent around public bookings (client and salon).
 *
 * Server side only. Never throws: a failed e-mail must not fail the booking.
 * Respects the salon setting "send e-mail confirmations" and its own Brevo config.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { EmailService, type SalonEmailConfig } from '@/lib/email/service';
import type { EmailLocale, EmailTemplateId } from '@/types/email';
import type { PublicSalonPayload, PublicBookingResult, PublicManagedBooking, PublicWaitlistResult } from './server';
import type { DepositOutcome } from '@/lib/domain/rules/publicBookingRules';
import { formatDurationMinutes } from '@/lib/domain/rules/pricingRules';

export interface SalonMailContext {
    enabled: boolean;
    salonEmail?: string;
    config?: SalonEmailConfig;
}

type Params = Record<string, string | number | boolean>;

/** Salon e-mail address and Brevo override, read with the admin client (not part of the public payload) */
export async function loadSalonMailContext(admin: SupabaseClient, salonId: number): Promise<SalonMailContext> {
    const [{ data: salon }, { data: settings }] = await Promise.all([
        admin.from('salons').select('email').eq('id', salonId).maybeSingle(),
        admin.from('salon_settings').select('send_email_confirmations, email_config').eq('salon_id', salonId).maybeSingle(),
    ]);
    const emailConfig = (settings?.email_config || null) as SalonEmailConfig | null;
    return {
        enabled: settings?.send_email_confirmations !== false,
        salonEmail: salon?.email || undefined,
        config: emailConfig && emailConfig.brevoApiKey ? emailConfig : undefined,
    };
}

const formatMoney = (amount: number, currency: string, locale: EmailLocale): string => {
    try {
        return new Intl.NumberFormat(locale === 'fr' ? 'fr-FR' : locale === 'es' ? 'es-ES' : 'en-US', { style: 'currency', currency }).format(amount);
    } catch {
        return `${amount.toFixed(2)} ${currency}`;
    }
};

const describeServices = (serviceNames: string[], addonNames: string[]): string =>
    [...serviceNames, ...addonNames.map(a => `+ ${a}`)].join(', ');

function salonParams(payload: PublicSalonPayload): Params {
    const { salon } = payload;
    return {
        salonName: salon.name,
        salonAddress: [salon.address, salon.city].filter(Boolean).join(', '),
        salonPhone: salon.phone || '',
    };
}

/** Returns true when the e-mail was handed to the provider */
async function send(ctx: SalonMailContext, to: { email: string; name?: string }, templateId: EmailTemplateId, params: Params, locale: EmailLocale, salonName: string): Promise<boolean> {
    if (!ctx.enabled) return false;
    try {
        const service = new EmailService(ctx.config);
        const result = await service.send({ to: [to], templateId, params, locale, senderName: salonName, salonEmailConfig: ctx.config });
        return result.success;
    } catch (error) {
        console.warn(`[publicBooking] e-mail ${templateId} not sent:`, error instanceof Error ? error.message : error);
        return false;
    }
}

export interface BookingMailInput {
    payload: PublicSalonPayload;
    ctx: SalonMailContext;
    locale: EmailLocale;
    result: PublicBookingResult;
    date: string;
    client: { firstName: string; lastName: string; phone: string; email?: string };
    notes?: string;
    manageUrl: string;
    checkoutUrl?: string;
    dashboardUrl: string;
}

/** After a public booking: receipt to the client, notice to the salon */
export async function sendBookingCreatedEmails(input: BookingMailInput): Promise<void> {
    const { payload, ctx, locale, result, client } = input;
    const currency = payload.salon.currency;
    const common: Params = {
        ...salonParams(payload),
        date: input.date,
        time: result.time,
        services: describeServices(result.serviceNames, result.addonNames),
        stylist: payload.workers.find(w => w.id === result.workerId)?.name || '',
        duration: formatDurationMinutes(result.duration),
        total: formatMoney(result.totalPrice, currency, locale),
        depositAmount: result.depositAmount > 0 ? formatMoney(result.depositAmount, currency, locale) : '',
        depositState: result.depositAmount > 0 ? 'Due' : '',
        notes: input.notes || '',
    };

    const jobs: Promise<boolean>[] = [];
    if (client.email) {
        jobs.push(send(ctx, { email: client.email, name: `${client.firstName} ${client.lastName}`.trim() }, 'booking-received', {
            ...common,
            clientFirstName: client.firstName,
            manageUrl: input.manageUrl,
            checkoutUrl: input.checkoutUrl || '',
            policyHours: payload.settings.cancellationHours,
        }, locale, payload.salon.name));
    }
    if (ctx.salonEmail) {
        jobs.push(send(ctx, { email: ctx.salonEmail, name: payload.salon.name }, 'booking-new-salon', {
            ...common,
            clientName: `${client.firstName} ${client.lastName}`.trim(),
            clientPhone: client.phone,
            dashboardUrl: input.dashboardUrl,
        }, locale, payload.salon.name));
    }
    await Promise.all(jobs);
}

/** Deposit paid (webhook): confirmation to the client */
export async function sendBookingConfirmedEmail(input: {
    payload: PublicSalonPayload; ctx: SalonMailContext; locale: EmailLocale; booking: PublicManagedBooking; clientEmail: string; manageUrl: string;
}): Promise<void> {
    const { payload, booking } = input;
    const currency = payload.salon.currency;
    await send(input.ctx, { email: input.clientEmail, name: booking.clientFirstName }, 'booking-confirmed', {
        ...salonParams(payload),
        clientFirstName: booking.clientFirstName,
        date: booking.date,
        time: booking.time,
        services: describeServices(booking.serviceNames, booking.addonNames),
        stylist: booking.workerName || '',
        duration: formatDurationMinutes(booking.duration),
        total: formatMoney(booking.totalPrice, currency, input.locale),
        depositAmount: booking.depositAmount > 0 ? formatMoney(booking.depositAmount, currency, input.locale) : '',
        depositState: booking.depositAmount > 0 ? 'Paid' : '',
        manageUrl: input.manageUrl,
        policyHours: payload.settings.cancellationHours,
    }, input.locale, payload.salon.name);
}

/** Reminder before the appointment (scheduled job). Returns true when the e-mail was sent. */
export async function sendBookingReminderEmail(input: {
    payload: PublicSalonPayload; ctx: SalonMailContext; locale: EmailLocale; booking: PublicManagedBooking; clientEmail: string; manageUrl: string;
}): Promise<boolean> {
    const { payload, booking } = input;
    const currency = payload.salon.currency;
    return send(input.ctx, { email: input.clientEmail, name: booking.clientFirstName }, 'booking-reminder', {
        ...salonParams(payload),
        clientFirstName: booking.clientFirstName,
        date: booking.date,
        time: booking.time,
        services: describeServices(booking.serviceNames, booking.addonNames),
        stylist: booking.workerName || '',
        duration: formatDurationMinutes(booking.duration),
        total: formatMoney(booking.totalPrice, currency, input.locale),
        depositAmount: booking.depositAmount > 0 ? formatMoney(booking.depositAmount, currency, input.locale) : '',
        depositState: booking.depositAmount > 0 && booking.depositStatus === 'paid' ? 'Paid' : booking.depositAmount > 0 ? 'Due' : '',
        // The salon's own rules, one per line (wash, late policy...)
        terms: (payload.settings.bookingTerms || []).join('\n'),
        manageUrl: input.manageUrl,
        policyHours: payload.settings.cancellationHours,
    }, input.locale, payload.salon.name);
}

/** Client cancelled from the public link */
export async function sendBookingCancelledEmail(input: {
    payload: PublicSalonPayload; ctx: SalonMailContext; locale: EmailLocale; booking: PublicManagedBooking; clientEmail?: string; depositOutcome: DepositOutcome; dashboardUrl: string;
}): Promise<void> {
    const { payload, booking } = input;
    const currency = payload.salon.currency;
    const depositState = input.depositOutcome === 'refundable' ? 'Refundable' : input.depositOutcome === 'kept' ? 'Kept' : '';
    const common: Params = {
        ...salonParams(payload),
        date: booking.date,
        time: booking.time,
        services: describeServices(booking.serviceNames, booking.addonNames),
        stylist: booking.workerName || '',
        total: formatMoney(booking.totalPrice, currency, input.locale),
        depositAmount: depositState ? formatMoney(booking.depositAmount, currency, input.locale) : '',
        depositState,
    };
    const jobs: Promise<boolean>[] = [];
    if (input.clientEmail) {
        jobs.push(send(input.ctx, { email: input.clientEmail, name: booking.clientFirstName }, 'booking-cancelled', { ...common, clientFirstName: booking.clientFirstName }, input.locale, payload.salon.name));
    }
    if (input.ctx.salonEmail) {
        jobs.push(send(input.ctx, { email: input.ctx.salonEmail, name: payload.salon.name }, 'booking-cancelled', {
            ...common, clientFirstName: payload.salon.name, notes: `Cancelled online by ${booking.clientFirstName}`, dashboardUrl: input.dashboardUrl,
        }, input.locale, payload.salon.name));
    }
    await Promise.all(jobs);
}

/** Client moved the appointment from the public link */
export async function sendBookingRescheduledEmail(input: {
    payload: PublicSalonPayload; ctx: SalonMailContext; locale: EmailLocale; booking: PublicManagedBooking; clientEmail?: string; manageUrl: string; dashboardUrl: string; previous: { date: string; time: string };
}): Promise<void> {
    const { payload, booking } = input;
    const currency = payload.salon.currency;
    const common: Params = {
        ...salonParams(payload),
        date: booking.date,
        time: booking.time,
        services: describeServices(booking.serviceNames, booking.addonNames),
        stylist: booking.workerName || '',
        duration: formatDurationMinutes(booking.duration),
        total: formatMoney(booking.totalPrice, currency, input.locale),
        notes: `${input.previous.date} ${input.previous.time} → ${booking.date} ${booking.time}`,
    };
    const jobs: Promise<boolean>[] = [];
    if (input.clientEmail) {
        jobs.push(send(input.ctx, { email: input.clientEmail, name: booking.clientFirstName }, 'booking-rescheduled', {
            ...common, clientFirstName: booking.clientFirstName, manageUrl: input.manageUrl, policyHours: payload.settings.cancellationHours,
        }, input.locale, payload.salon.name));
    }
    if (input.ctx.salonEmail) {
        jobs.push(send(input.ctx, { email: input.ctx.salonEmail, name: payload.salon.name }, 'booking-rescheduled', {
            ...common, clientFirstName: payload.salon.name, dashboardUrl: input.dashboardUrl,
        }, input.locale, payload.salon.name));
    }
    await Promise.all(jobs);
}

/** Waitlist request: receipt to the client, notice to the salon */
export async function sendWaitlistEmails(input: {
    payload: PublicSalonPayload; ctx: SalonMailContext; locale: EmailLocale; result: PublicWaitlistResult; client: { firstName: string; lastName: string; phone: string; email?: string }; notes?: string; dashboardUrl: string;
}): Promise<void> {
    const { payload, result, client } = input;
    const currency = payload.salon.currency;
    const common: Params = {
        ...salonParams(payload),
        date: result.preferredDate,
        services: describeServices(result.serviceNames, result.addonNames),
        stylist: result.workerName || '',
        duration: formatDurationMinutes(result.duration),
        total: formatMoney(result.totalPrice, currency, input.locale),
        notes: input.notes || '',
    };
    const jobs: Promise<boolean>[] = [];
    if (client.email) {
        jobs.push(send(input.ctx, { email: client.email, name: `${client.firstName} ${client.lastName}`.trim() }, 'waitlist-received', { ...common, clientFirstName: client.firstName }, input.locale, payload.salon.name));
    }
    if (input.ctx.salonEmail) {
        jobs.push(send(input.ctx, { email: input.ctx.salonEmail, name: payload.salon.name }, 'waitlist-received', {
            ...common, clientFirstName: payload.salon.name, notes: `${client.firstName} ${client.lastName} (${client.phone})${input.notes ? ` - ${input.notes}` : ''}`, dashboardUrl: input.dashboardUrl,
        }, input.locale, payload.salon.name));
    }
    await Promise.all(jobs);
}
