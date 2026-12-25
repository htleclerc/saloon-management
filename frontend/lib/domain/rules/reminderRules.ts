/**
 * Appointment reminders (lot 4b)
 *
 * Decides which bookings need a reminder, on which channel, and builds the text message.
 * Pure functions, no I/O: the scheduled job loads the bookings and sends the messages.
 */

import type { BookingStatus, DepositStatus } from '@/types';

export type ReminderLocale = 'en' | 'fr' | 'es';

/** Reminder sent this many hours before the appointment unless the salon chose otherwise */
export const DEFAULT_REMINDER_HOURS = 24;
export const MIN_REMINDER_HOURS = 1;
export const MAX_REMINDER_HOURS = 168;

/** Too late to be useful: no reminder for an appointment starting within the hour */
export const MIN_LEAD_MINUTES = 60;

/** A client who booked moments ago already holds the confirmation: no reminder on top of it */
export const FRESH_BOOKING_MINUTES = 60;

export const clampReminderHours = (value: unknown): number => {
    const n = Math.round(Number(value));
    if (!Number.isFinite(n) || n <= 0) return DEFAULT_REMINDER_HOURS;
    return Math.min(MAX_REMINDER_HOURS, Math.max(MIN_REMINDER_HOURS, n));
};

export interface LocalDateTime {
    date: string; // YYYY-MM-DD
    time: string; // HH:mm
}

/** Wall-clock date and time of an instant in the salon's time zone (bookings are stored in salon time) */
export const salonLocalDateTime = (now: Date, timeZone?: string): LocalDateTime => {
    const read = (zone: string): LocalDateTime => {
        const parts = new Intl.DateTimeFormat('en-CA', {
            timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
        }).formatToParts(now);
        const get = (type: string): string => parts.find(p => p.type === type)?.value || '00';
        return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${get('hour')}:${get('minute')}` };
    };
    try {
        return read(timeZone || 'UTC');
    } catch {
        // Unknown time zone name in the salon settings
        return read('UTC');
    }
};

const toEpochMinutes = (value: LocalDateTime): number => {
    const [y, m, d] = value.date.split('-').map(Number);
    const [hh, mm] = value.time.slice(0, 5).split(':').map(Number);
    return Math.floor(Date.UTC(y, (m || 1) - 1, d || 1, hh || 0, mm || 0) / 60000);
};

/** Minutes from `from` to `to`, both wall-clock values of the same time zone */
export const minutesBetween = (from: LocalDateTime, to: LocalDateTime): number => toEpochMinutes(to) - toEpochMinutes(from);

export interface ReminderCandidate {
    date: string;
    time: string;
    status: BookingStatus;
    depositStatus?: DepositStatus | null;
    reminderSentAt?: string | Date | null;
    createdAt?: string | Date | null;
}

/**
 * A reminder is due when the appointment is still expected (confirmed, or pending without an
 * unpaid deposit), starts within the salon's reminder delay, has not been reminded yet,
 * and was not booked moments ago.
 */
export const isReminderDue = (booking: ReminderCandidate, now: Date, hoursBefore: number, timeZone?: string): boolean => {
    if (booking.reminderSentAt) return false;

    const expected = booking.status === 'Confirmed' || (booking.status === 'Pending' && booking.depositStatus !== 'pending');
    if (!expected) return false;

    const minutesLeft = minutesBetween(salonLocalDateTime(now, timeZone), { date: booking.date, time: booking.time });
    if (minutesLeft < MIN_LEAD_MINUTES || minutesLeft > clampReminderHours(hoursBefore) * 60) return false;

    if (booking.createdAt) {
        const created = new Date(booking.createdAt).getTime();
        if (Number.isFinite(created) && now.getTime() - created < FRESH_BOOKING_MINUTES * 60000) return false;
    }
    return true;
};

export interface ReminderChannelInput {
    /** Salon setting "send e-mail confirmations" */
    salonSendsEmails: boolean;
    /** Salon setting "send SMS reminders" */
    salonSendsSms: boolean;
    /** The client ticked "text me a reminder" when booking */
    smsOptIn: boolean;
    email?: string | null;
    phone?: string | null;
}

/** Channels to use for one booking. SMS needs both the salon setting and the client's consent. */
export const reminderChannels = (input: ReminderChannelInput): { email: boolean; sms: boolean } => ({
    email: input.salonSendsEmails && !!input.email && input.email.includes('@'),
    sms: input.salonSendsSms && input.smsOptIn && toSmsRecipient(input.phone) !== null,
});

/**
 * Phone number in the format expected by the SMS provider: digits only, country code first.
 * A number typed without country code is read as a national number of `defaultCountryCode`
 * (US "1" by default). Returns null when the number cannot be a mobile number.
 */
export const toSmsRecipient = (phone: string | null | undefined, defaultCountryCode = '1'): string | null => {
    if (!phone) return null;
    const trimmed = phone.trim();
    let digits = trimmed.replace(/\D/g, '');
    if (trimmed.startsWith('+')) {
        // Already international
    } else if (trimmed.startsWith('00')) {
        digits = digits.slice(2);
    } else if (defaultCountryCode === '1') {
        if (digits.length === 10) digits = `1${digits}`;
        else if (!(digits.length === 11 && digits.startsWith('1'))) return null;
    } else {
        digits = `${defaultCountryCode}${digits.replace(/^0+/, '')}`;
    }
    return digits.length >= 8 && digits.length <= 15 ? digits : null;
};

/** Numeric date, safe for plain text messages: 12/21/2026 (en) or 21/12/2026 (fr, es) */
export const formatReminderDate = (date: string, locale: ReminderLocale): string => {
    const [y, m, d] = date.split('-');
    if (!y || !m || !d) return date;
    return locale === 'en' ? `${m}/${d}/${y}` : `${d}/${m}/${y}`;
};

export interface ReminderSmsInput {
    salonName: string;
    date: string;
    time: string;
    locale: ReminderLocale;
    /** Self-service link; left out when the message would get too long without it being useful */
    manageUrl?: string;
}

/** Text of the reminder. Kept short: one message is 160 characters, a long link makes it two. */
export const buildReminderSms = (input: ReminderSmsInput): string => {
    const date = formatReminderDate(input.date, input.locale);
    const time = input.time.slice(0, 5);
    const salon = input.salonName.trim();
    const link = input.manageUrl ? input.manageUrl.trim() : '';
    if (input.locale === 'fr') {
        return `${salon} : rappel de votre rendez-vous le ${date} à ${time}.${link ? ` Modifier ou annuler : ${link}` : ''}`;
    }
    if (input.locale === 'es') {
        return `${salon}: recordatorio de tu cita el ${date} a las ${time}.${link ? ` Cambiar o cancelar: ${link}` : ''}`;
    }
    return `${salon}: reminder of your appointment on ${date} at ${time}.${link ? ` Change or cancel: ${link}` : ''}`;
};

/** Characters of the basic GSM 7-bit alphabet; anything else forces the (shorter) unicode encoding */
const GSM_7BIT = /^[A-Za-z0-9 @£$¥èéùìòÇ\n\rØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ!"#¤%&'()*+,\-./:;<=>?¡ÄÖÑÜ§¿äöñüà^{}\\[~\]|€]*$/;

export const needsUnicodeSms = (content: string): boolean => !GSM_7BIT.test(content);

/**
 * Sender shown on the phone: at most 11 letters or digits (provider limit), from the salon name.
 * "Adorable Braids" -> "AdorableBra"
 */
export const smsSenderFromName = (name: string, fallback = 'Salon'): string => {
    const clean = name.normalize('NFD').replace(/[^A-Za-z0-9]/g, '').slice(0, 11);
    return clean.length >= 3 ? clean : fallback;
};

export const toReminderLocale = (value: unknown): ReminderLocale => (value === 'fr' || value === 'es' ? value : 'en');
