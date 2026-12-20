/**
 * Public booking - server side
 *
 * Reads a salon's public catalog and creates bookings for clients without an account.
 * Runs only in API routes with the Supabase admin client: inputs are validated with Zod,
 * prices and deposits are recomputed here (never trusted from the browser), and only
 * public fields are returned.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { BookingStatus, DepositStatus, DepositType, OpeningHours } from '@/types';
import { calculateBookingTotals, calculateDeposit, buildAddonSnapshots } from '@/lib/domain/rules/pricingRules';
import { computeAvailability, pickLeastBusyWorker, toMinutes, toTimeString, type AvailabilityBooking, type AvailabilitySlot, type WorkerDayWindow } from '@/lib/domain/rules/availabilityRules';
import { workerHoursOn } from '@/lib/domain/rules/scheduleRules';
import type { ServiceUnavailability, WeeklySchedule, WorkerTimeOff } from '@/types';
import { addDaysIso, currentAndUpcomingPeriods, findUnavailableServices, nextBookableDate } from '@/lib/domain/rules/serviceAvailabilityRules';
import type { PublicBookingRequest, PublicRescheduleRequest, PublicWaitlistRequest } from '@/lib/validators/publicBooking.schemas';
import { decideSelfService, depositOutcomeOnCancel, statusAfterClientReschedule, type DepositOutcome, type SelfServiceDenial } from '@/lib/domain/rules/publicBookingRules';

// ============================================================
// Public payloads
// ============================================================

export interface PublicSalon {
    id: number;
    name: string;
    slug: string;
    address?: string;
    city?: string;
    phone?: string;
    logoUrl?: string;
    currency: string;
    timezone: string;
}

export interface PublicSalonSettings {
    allowOnlineBooking: boolean;
    bookingSlotDuration: number;
    bookingAdvanceDays: number;
    depositType: DepositType;
    depositValue: number;
    bookingTerms: string[];
    openingHours: OpeningHours[];
    /** Minimum notice (hours) for a client to cancel or reschedule online */
    cancellationHours: number;
    /** The salon sends reminders by text message: the booking page asks for the client's consent */
    smsReminders: boolean;
}

export interface PublicService {
    id: number;
    categoryId?: number;
    name: string;
    description?: string;
    /** Cover photo shown in the catalog */
    imageUrl?: string;
    price: number;
    duration: number;
    addonIds: number[];
    /** Current and upcoming periods when the service cannot be booked (no reason exposed) */
    unavailablePeriods: Pick<ServiceUnavailability, 'startDate' | 'endDate'>[];
}

/** A selected service is closed on the requested date */
export interface PublicServiceClosure {
    serviceId: number;
    serviceName: string;
    startDate: string;
    endDate: string;
    /** First date on which every selected service can be booked again */
    nextDate: string;
}

export interface PublicCategory { id: number; name: string; displayOrder: number }
export interface PublicAddon { id: number; name: string; description?: string; extraPrice: number; extraDuration: number }
export interface PublicWorker { id: number; name: string; avatarUrl?: string; specialties: string[] }

export interface PublicSalonPayload {
    salon: PublicSalon;
    settings: PublicSalonSettings;
    categories: PublicCategory[];
    services: PublicService[];
    addons: PublicAddon[];
    workers: PublicWorker[];
}

export interface PublicBookingResult {
    bookingId: number;
    clientId: number;
    status: string;
    totalPrice: number;
    depositAmount: number;
    workerId?: number;
    time: string;
    endTime: string;
    /** Secret token of the client self-service link */
    manageToken: string;
    duration: number;
    serviceNames: string[];
    addonNames: string[];
}

export class PublicBookingError extends Error {
    constructor(message: string, public readonly status: number = 400) {
        super(message);
        this.name = 'PublicBookingError';
    }
}

type Admin = SupabaseClient;

// ============================================================
// Helpers (pure)
// ============================================================

/** Digits only, used to match an existing client by phone */
export const normalizePhone = (phone: string): string => phone.replace(/\D/g, '');

/** "Nadine" / "Falone" -> "Nadine Falone" */
export const fullName = (firstName: string, lastName: string): string => `${firstName.trim()} ${lastName.trim()}`.trim();

const num = (v: unknown, fallback = 0): number => {
    const n = typeof v === 'number' ? v : Number(v);
    return Number.isFinite(n) ? n : fallback;
};

const isoDay = (d: Date): string => `${d.getFullYear()}-${(d.getMonth() + 1).toString().padStart(2, '0')}-${d.getDate().toString().padStart(2, '0')}`;

/**
 * Closure hit by a selection of services on a date, if any: the first closed service
 * and the first date on which the whole selection is bookable again.
 */
export function findServiceClosure(payload: PublicSalonPayload, serviceIds: number[], date: string): PublicServiceClosure | undefined {
    const selected = payload.services.filter(s => serviceIds.includes(s.id));
    const blocked = findUnavailableServices(selected, date);
    if (blocked.length === 0) return undefined;

    let nextDate = date;
    for (let guard = 0; guard < 50; guard++) {
        const stillBlocked = findUnavailableServices(selected, nextDate);
        if (stillBlocked.length === 0) break;
        nextDate = stillBlocked
            .map(b => nextBookableDate(selected.find(s => s.id === b.serviceId)?.unavailablePeriods, nextDate))
            .reduce((latest, d) => (d > latest ? d : latest), nextDate);
    }

    const first = blocked[0];
    return { serviceId: first.serviceId, serviceName: first.serviceName, startDate: first.period.startDate, endDate: first.period.endDate, nextDate };
}

const closureMessage = (closure: PublicServiceClosure): string =>
    `"${closure.serviceName}" is not available from ${closure.startDate} to ${closure.endDate}. Please choose another date.`;

// ============================================================
// Catalog
// ============================================================

export async function getPublicSalon(admin: Admin, slug: string, now: Date = new Date()): Promise<PublicSalonPayload | null> {
    const { data: salon } = await admin
        .from('salons')
        .select('id, name, slug, address, city, phone, logo_url, currency, timezone, is_active')
        .eq('slug', slug)
        .single();

    if (!salon || salon.is_active === false) return null;

    const [{ data: settings }, { data: categories }, { data: services }, { data: addons }, { data: links }, { data: workers }] = await Promise.all([
        admin.from('salon_settings').select('*').eq('salon_id', salon.id).maybeSingle(),
        admin.from('service_categories').select('id, name, display_order').eq('salon_id', salon.id).eq('is_active', true).order('display_order'),
        // '*' on purpose: a column added by a migration not applied yet must not break the public page
        admin.from('services').select('*').eq('salon_id', salon.id).eq('is_active', true).order('name'),
        admin.from('service_addons').select('id, name, description, extra_price, extra_duration, display_order').eq('salon_id', salon.id).eq('is_active', true).order('display_order'),
        admin.from('service_addon_links').select('service_id, addon_id'),
        admin.from('workers').select('id, name, avatar_url, specialties').eq('salon_id', salon.id).eq('status', 'Active').eq('is_active', true).order('name'),
    ]);

    const activeAddonIds = new Set((addons || []).map((a: { id: number }) => a.id));
    const serviceIds = new Set((services || []).map((s: { id: number }) => s.id));
    const linksByService = new Map<number, number[]>();
    for (const link of (links || []) as { service_id: number; addon_id: number }[]) {
        if (!serviceIds.has(link.service_id) || !activeAddonIds.has(link.addon_id)) continue;
        linksByService.set(link.service_id, [...(linksByService.get(link.service_id) || []), link.addon_id]);
    }

    // Keep closures still running yesterday: the server day can be ahead of the salon's
    const since = addDaysIso(isoDay(now), -1);

    return {
        salon: {
            id: salon.id,
            name: salon.name,
            slug: salon.slug,
            address: salon.address || undefined,
            city: salon.city || undefined,
            phone: salon.phone || undefined,
            logoUrl: salon.logo_url || undefined,
            currency: salon.currency || 'USD',
            timezone: salon.timezone || 'UTC',
        },
        settings: {
            allowOnlineBooking: settings?.allow_online_booking !== false,
            bookingSlotDuration: num(settings?.booking_slot_duration, 30) || 30,
            bookingAdvanceDays: num(settings?.booking_advance_days, 30) || 30,
            depositType: (settings?.deposit_type as DepositType) || 'none',
            depositValue: num(settings?.deposit_value),
            bookingTerms: Array.isArray(settings?.booking_terms) ? settings.booking_terms : [],
            openingHours: Array.isArray(settings?.opening_hours) ? settings.opening_hours : [],
            cancellationHours: settings?.cancellation_hours === null || settings?.cancellation_hours === undefined ? 24 : num(settings.cancellation_hours, 24),
            smsReminders: settings?.send_sms_reminders === true,
        },
        categories: (categories || []).map((c: { id: number; name: string; display_order: number | null }) => ({ id: c.id, name: c.name, displayOrder: c.display_order ?? 0 })),
        services: (services || []).map((s: { id: number; category_id: number | null; name: string; description: string | null; image_url?: string | null; price: unknown; duration: unknown; unavailable_periods?: unknown }) => ({
            id: s.id,
            categoryId: s.category_id ?? undefined,
            name: s.name,
            description: s.description || undefined,
            imageUrl: s.image_url || undefined,
            price: num(s.price),
            duration: num(s.duration),
            addonIds: linksByService.get(s.id) || [],
            unavailablePeriods: currentAndUpcomingPeriods(s.unavailable_periods as ServiceUnavailability[] | undefined, since).map(p => ({ startDate: p.startDate, endDate: p.endDate })),
        })),
        addons: (addons || []).map((a: { id: number; name: string; description: string | null; extra_price: unknown; extra_duration: unknown }) => ({
            id: a.id, name: a.name, description: a.description || undefined, extraPrice: num(a.extra_price), extraDuration: num(a.extra_duration),
        })),
        workers: (workers || []).map((w: { id: number; name: string; avatar_url: string | null; specialties: string[] | null }) => ({
            id: w.id, name: w.name, avatarUrl: w.avatar_url || undefined, specialties: w.specialties || [],
        })),
    };
}

// ============================================================
// Availability
// ============================================================

async function loadDayBookings(admin: Admin, salonId: number, date: string): Promise<AvailabilityBooking[]> {
    const { data } = await admin
        .from('bookings')
        .select('id, time, duration, status, booking_workers(worker_id)')
        .eq('salon_id', salonId)
        .eq('date', date)
        .or('is_active.eq.true,is_active.is.null');

    return (data || []).map((b: { id: number; time: string; duration: number; status: string; booking_workers?: { worker_id: number }[] }) => ({
        id: b.id,
        time: String(b.time).slice(0, 5),
        duration: num(b.duration),
        status: b.status,
        workerIds: (b.booking_workers || []).map(bw => bw.worker_id),
    }));
}

/**
 * Working window of each stylist on a date: approved time off, then the stylist's own
 * weekly schedule, then the salon opening hours. Never throws (falls back to full hours).
 */
async function loadWorkerHours(admin: Admin, payload: PublicSalonPayload, date: string): Promise<Record<number, WorkerDayWindow>> {
    const ids = payload.workers.map(w => w.id);
    if (ids.length === 0) return {};
    try {
        const [{ data: workers }, { data: timeOffs }] = await Promise.all([
            admin.from('workers').select('id, weekly_schedule').in('id', ids),
            admin.from('worker_time_off').select('id, worker_id, start_date, end_date, status, reason').eq('salon_id', payload.salon.id).eq('status', 'approved').lte('start_date', date).gte('end_date', date),
        ]);
        const offs: WorkerTimeOff[] = (timeOffs || []).map((t: { id: number; worker_id: number; start_date: string; end_date: string; status: string; reason: string | null }) => ({
            id: t.id, salonId: payload.salon.id, workerId: t.worker_id, startDate: t.start_date, endDate: t.end_date, status: 'approved', reason: t.reason ?? undefined,
            createdAt: new Date(), updatedAt: new Date(), createdBy: 'SYSTEM', updatedBy: 'SYSTEM',
        }));
        const result: Record<number, WorkerDayWindow> = {};
        for (const w of (workers || []) as { id: number; weekly_schedule: WeeklySchedule | null }[]) {
            const hours = workerHoursOn({ id: w.id, weeklySchedule: w.weekly_schedule ?? undefined }, date, payload.settings.openingHours, offs);
            result[w.id] = { active: hours.active, start: hours.start, end: hours.end };
        }
        return result;
    } catch (error) {
        console.warn('Public booking: could not load stylist hours, using salon hours', error);
        return {};
    }
}

export async function getPublicAvailability(
    admin: Admin,
    payload: PublicSalonPayload,
    query: { date: string; duration: number; workerId?: number; now?: Date }
): Promise<AvailabilitySlot[]> {
    const [bookings, workerHours] = await Promise.all([loadDayBookings(admin, payload.salon.id, query.date), loadWorkerHours(admin, payload, query.date)]);
    return computeAvailability({
        date: query.date,
        openingHours: payload.settings.openingHours,
        slotInterval: payload.settings.bookingSlotDuration,
        duration: query.duration,
        bookings,
        workerIds: payload.workers.map(w => w.id),
        requestedWorkerId: query.workerId,
        now: query.now ?? new Date(),
        workerHours,
    });
}

// ============================================================
// Booking creation
// ============================================================

async function findOrCreateClient(admin: Admin, salonId: number, client: PublicBookingRequest['client']): Promise<number> {
    const email = client.email ? client.email.trim().toLowerCase() : '';
    const phoneDigits = normalizePhone(client.phone);
    const name = fullName(client.firstName, client.lastName);

    const { data: candidates } = await admin
        .from('clients')
        .select('id, email, phone')
        .eq('salon_id', salonId)
        .limit(500);

    const match = (candidates || []).find((c: { id: number; email: string | null; phone: string | null }) =>
        (email && c.email && c.email.toLowerCase() === email) ||
        (phoneDigits && c.phone && normalizePhone(c.phone) === phoneDigits)
    );
    if (match) return match.id;

    const { data: created, error } = await admin
        .from('clients')
        .insert([{ salon_id: salonId, name, email: email || null, phone: client.phone.trim(), is_active: true, created_by: 'PUBLIC', updated_by: 'PUBLIC' }])
        .select('id')
        .single();

    if (error || !created) throw new PublicBookingError(`Could not create client: ${error?.message || 'unknown error'}`, 500);
    return created.id;
}

export async function createPublicBooking(
    admin: Admin,
    payload: PublicSalonPayload,
    input: PublicBookingRequest,
    now: Date = new Date()
): Promise<PublicBookingResult> {
    const { salon, settings } = payload;
    if (!settings.allowOnlineBooking) throw new PublicBookingError('Online booking is disabled for this salon', 403);
    if (settings.bookingTerms.length > 0 && !input.termsAccepted) throw new PublicBookingError('You must accept the salon booking terms', 400);

    // Catalog checks: every service and add-on must exist and the add-ons must be offered on the selected services
    const services = input.serviceIds.map(id => payload.services.find(s => s.id === id));
    if (services.some(s => !s)) throw new PublicBookingError('Unknown service', 400);
    const validServices = services as PublicService[];
    const offeredAddonIds = new Set(validServices.flatMap(s => s.addonIds));
    const addons = input.addonIds.map(id => payload.addons.find(a => a.id === id));
    if (addons.some(a => !a) || input.addonIds.some(id => !offeredAddonIds.has(id))) {
        throw new PublicBookingError('An extra is not available for the selected services', 400);
    }
    const validAddons = addons as PublicAddon[];
    if (input.workerId !== undefined && !payload.workers.some(w => w.id === input.workerId)) {
        throw new PublicBookingError('Unknown stylist', 400);
    }

    // Booking window
    const [y, m, d] = input.date.split('-').map(Number);
    const bookingDay = new Date(y, m - 1, d);
    const maxDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + settings.bookingAdvanceDays);
    if (bookingDay > maxDay) throw new PublicBookingError(`Bookings are open up to ${settings.bookingAdvanceDays} days ahead`, 400);

    // A service can be closed over a period (season, training...)
    const closure = findServiceClosure(payload, input.serviceIds, input.date);
    if (closure) throw new PublicBookingError(closureMessage(closure), 409);

    // Totals and deposit recomputed server side
    const totals = calculateBookingTotals(validServices, validAddons);
    const duration = totals.totalDuration > 0 ? totals.totalDuration : settings.bookingSlotDuration;
    const depositAmount = calculateDeposit(totals.totalPrice, settings);

    // Slot must still be free
    const [dayBookings, workerHours] = await Promise.all([loadDayBookings(admin, salon.id, input.date), loadWorkerHours(admin, payload, input.date)]);
    const slots = computeAvailability({
        date: input.date,
        openingHours: settings.openingHours,
        slotInterval: settings.bookingSlotDuration,
        duration,
        bookings: dayBookings,
        workerIds: payload.workers.map(w => w.id),
        requestedWorkerId: input.workerId,
        now,
        workerHours,
    });
    const slot = slots.find(s => s.time === input.time);
    if (!slot || !slot.available) throw new PublicBookingError('This time slot is no longer available', 409);

    // Stylist: the requested one, or the least loaded free stylist
    const workerId = input.workerId ?? pickLeastBusyWorker(slot.freeWorkerIds, dayBookings);

    const clientId = await findOrCreateClient(admin, salon.id, input.client);

    const endTime = toTimeString(toMinutes(input.time) + duration);
    const status = 'Pending';
    const { data: booking, error } = await admin
        .from('bookings')
        .insert([{
            salon_id: salon.id,
            client_id: clientId,
            date: input.date,
            time: input.time,
            end_time: endTime,
            duration,
            status,
            notes: input.notes || null,
            is_sensitive: false,
            total_price: totals.totalPrice,
            deposit_amount: depositAmount,
            deposit_status: depositAmount > 0 ? 'pending' : 'none',
            terms_accepted_at: input.termsAccepted ? now.toISOString() : null,
            created_by: 'PUBLIC',
            updated_by: 'PUBLIC',
        }])
        .select('id, manage_token')
        .single();

    if (error || !booking) throw new PublicBookingError(`Could not create booking: ${error?.message || 'unknown error'}`, 500);

    // Language and SMS consent feed the reminders. Written apart from the booking itself:
    // a reminder detail must never make a booking fail.
    const { error: reminderError } = await admin
        .from('bookings')
        .update({ locale: input.locale ?? null, sms_opt_in: payload.settings.smsReminders && input.smsOptIn === true })
        .eq('id', booking.id);
    if (reminderError) console.warn(`Reminder preferences not saved for booking ${booking.id}: ${reminderError.message}`);

    const junctions: PromiseLike<unknown>[] = [
        admin.from('booking_services').insert(validServices.map(s => ({ booking_id: booking.id, service_id: s.id }))),
    ];
    if (workerId !== undefined) {
        junctions.push(admin.from('booking_workers').insert([{ booking_id: booking.id, worker_id: workerId, is_primary: true }]));
    }
    if (validAddons.length > 0) {
        junctions.push(admin.from('booking_addons').insert(
            buildAddonSnapshots(booking.id, validAddons).map(a => ({
                booking_id: a.bookingId, addon_id: a.addonId, name: a.name, price_snapshot: a.priceSnapshot, duration_snapshot: a.durationSnapshot,
            }))
        ));
    }
    junctions.push(admin.from('interaction_history').insert([{
        salon_id: salon.id, entity_type: 'booking', entity_id: booking.id, user_code: 'PUBLIC',
        action: 'created', comment: `Online booking by ${fullName(input.client.firstName, input.client.lastName)}`,
    }]));
    await Promise.all(junctions);

    return {
        bookingId: booking.id,
        clientId,
        status,
        totalPrice: totals.totalPrice,
        depositAmount,
        workerId,
        time: input.time,
        endTime,
        manageToken: String(booking.manage_token || ''),
        duration,
        serviceNames: validServices.map(s => s.name),
        addonNames: validAddons.map(a => a.name),
    };
}

// ============================================================
// Client self-service (manage link)
// ============================================================

/** What the client sees on /book/<slug>/manage/<token> */
export interface PublicManagedBooking {
    bookingId: number;
    status: BookingStatus;
    date: string;
    time: string;
    endTime: string;
    duration: number;
    clientFirstName: string;
    serviceIds: number[];
    serviceNames: string[];
    addonNames: string[];
    workerName?: string;
    workerId?: number;
    totalPrice: number;
    depositAmount: number;
    depositStatus: DepositStatus;
    notes?: string;
    cancellationHours: number;
    canCancel: boolean;
    canReschedule: boolean;
    /** Why the client cannot act, when they cannot */
    blockedReason?: SelfServiceDenial;
    cancelledAt?: string;
}

interface ManagedBookingRow {
    id: number;
    client_id: number | null;
    date: string;
    time: string;
    end_time: string | null;
    duration: number;
    status: BookingStatus;
    notes: string | null;
    total_price: unknown;
    deposit_amount: unknown;
    deposit_status: DepositStatus | null;
    cancelled_at: string | null;
    is_active: boolean | null;
    booking_workers?: { worker_id: number; is_primary: boolean }[];
    booking_services?: { service_id: number }[];
    booking_addons?: { addon_id: number; name: string }[];
    clients?: { name: string; email: string | null; phone: string | null } | { name: string; email: string | null; phone: string | null }[] | null;
}

const MANAGED_SELECT = 'id, client_id, date, time, end_time, duration, status, notes, total_price, deposit_amount, deposit_status, cancelled_at, is_active, booking_workers(worker_id, is_primary), booking_services(service_id), booking_addons(addon_id, name), clients(name, email, phone)';

const clientOf = (row: ManagedBookingRow): { name: string; email: string | null; phone: string | null } | null =>
    Array.isArray(row.clients) ? (row.clients[0] ?? null) : (row.clients ?? null);

async function loadManagedRow(admin: Admin, salonId: number, token: string): Promise<ManagedBookingRow> {
    const { data } = await admin
        .from('bookings')
        .select(MANAGED_SELECT)
        .eq('salon_id', salonId)
        .eq('manage_token', token)
        .maybeSingle();
    if (!data || (data as ManagedBookingRow).is_active === false) throw new PublicBookingError('Appointment not found', 404);
    return data as unknown as ManagedBookingRow;
}

function toManagedBooking(payload: PublicSalonPayload, row: ManagedBookingRow, now: Date): PublicManagedBooking {
    const primary = (row.booking_workers || []).find(w => w.is_primary) || (row.booking_workers || [])[0];
    const worker = primary ? payload.workers.find(w => w.id === primary.worker_id) : undefined;
    const serviceIds = (row.booking_services || []).map(s => s.service_id);
    const decision = decideSelfService({ date: row.date, time: String(row.time).slice(0, 5), status: row.status }, payload.settings.cancellationHours, now);
    const client = clientOf(row);
    return {
        bookingId: row.id,
        status: row.status,
        date: row.date,
        time: String(row.time).slice(0, 5),
        endTime: String(row.end_time || '').slice(0, 5),
        duration: num(row.duration),
        clientFirstName: (client?.name || '').split(' ')[0] || '',
        serviceIds,
        serviceNames: serviceIds.map(id => payload.services.find(s => s.id === id)?.name).filter((n): n is string => !!n),
        addonNames: (row.booking_addons || []).map(a => a.name),
        workerName: worker?.name,
        workerId: worker?.id,
        totalPrice: num(row.total_price),
        depositAmount: num(row.deposit_amount),
        depositStatus: row.deposit_status || 'none',
        notes: row.notes || undefined,
        cancellationHours: payload.settings.cancellationHours,
        canCancel: decision.allowed,
        canReschedule: decision.allowed,
        blockedReason: decision.allowed ? undefined : decision.reason,
        cancelledAt: row.cancelled_at || undefined,
    };
}

export async function getPublicManagedBooking(admin: Admin, payload: PublicSalonPayload, token: string, now: Date = new Date()): Promise<PublicManagedBooking> {
    const row = await loadManagedRow(admin, payload.salon.id, token);
    return toManagedBooking(payload, row, now);
}

export interface PublicCancelResult {
    booking: PublicManagedBooking;
    depositOutcome: DepositOutcome;
    clientEmail?: string;
}

export async function cancelPublicBooking(
    admin: Admin,
    payload: PublicSalonPayload,
    token: string,
    reason: string | undefined,
    now: Date = new Date()
): Promise<PublicCancelResult> {
    const row = await loadManagedRow(admin, payload.salon.id, token);
    const decision = decideSelfService({ date: row.date, time: String(row.time).slice(0, 5), status: row.status }, payload.settings.cancellationHours, now);
    if (!decision.allowed) throw new PublicBookingError(selfServiceMessage(decision.reason, payload.settings.cancellationHours), 409);

    const depositOutcome = depositOutcomeOnCancel(row.deposit_status || 'none', decision.hoursUntilStart, payload.settings.cancellationHours);
    const updates: Record<string, unknown> = {
        status: 'Cancelled',
        cancelled_at: now.toISOString(),
        cancellation_reason: reason || null,
        updated_by: 'PUBLIC',
        updated_at: now.toISOString(),
    };
    if (depositOutcome === 'dropped') updates.deposit_status = 'none';

    const { error } = await admin.from('bookings').update(updates).eq('id', row.id);
    if (error) throw new PublicBookingError(`Could not cancel: ${error.message}`, 500);

    await admin.from('interaction_history').insert([{
        salon_id: payload.salon.id, entity_type: 'booking', entity_id: row.id, user_code: 'PUBLIC',
        action: 'cancelled', comment: `Cancelled by the client from the public link${reason ? `: ${reason}` : ''}${depositOutcome === 'kept' ? ' (deposit kept: late cancellation)' : depositOutcome === 'refundable' ? ' (deposit refundable)' : ''}`,
    }]);

    const updated: ManagedBookingRow = { ...row, status: 'Cancelled', cancelled_at: now.toISOString(), deposit_status: depositOutcome === 'dropped' ? 'none' : row.deposit_status };
    return { booking: toManagedBooking(payload, updated, now), depositOutcome, clientEmail: clientOf(row)?.email || undefined };
}

export interface PublicRescheduleResult {
    booking: PublicManagedBooking;
    previousDate: string;
    previousTime: string;
    clientEmail?: string;
}

export async function reschedulePublicBooking(
    admin: Admin,
    payload: PublicSalonPayload,
    token: string,
    input: PublicRescheduleRequest,
    now: Date = new Date()
): Promise<PublicRescheduleResult> {
    const { settings } = payload;
    const row = await loadManagedRow(admin, payload.salon.id, token);
    const decision = decideSelfService({ date: row.date, time: String(row.time).slice(0, 5), status: row.status }, settings.cancellationHours, now);
    if (!decision.allowed) throw new PublicBookingError(selfServiceMessage(decision.reason, settings.cancellationHours), 409);

    const [y, m, d] = input.date.split('-').map(Number);
    const bookingDay = new Date(y, m - 1, d);
    const maxDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + settings.bookingAdvanceDays);
    if (bookingDay > maxDay) throw new PublicBookingError(`Bookings are open up to ${settings.bookingAdvanceDays} days ahead`, 400);

    const closure = findServiceClosure(payload, (row.booking_services || []).map(bs => bs.service_id), input.date);
    if (closure) throw new PublicBookingError(closureMessage(closure), 409);

    const duration = num(row.duration) || settings.bookingSlotDuration;
    const primary = (row.booking_workers || []).find(w => w.is_primary) || (row.booking_workers || [])[0];
    const requestedWorkerId = primary?.worker_id;

    // The booking itself must not block its own new slot
    const [allDayBookings, workerHours] = await Promise.all([loadDayBookings(admin, payload.salon.id, input.date), loadWorkerHours(admin, payload, input.date)]);
    const dayBookings = allDayBookings.filter(b => b.id !== row.id);
    const slots = computeAvailability({
        date: input.date,
        openingHours: settings.openingHours,
        slotInterval: settings.bookingSlotDuration,
        duration,
        bookings: dayBookings,
        workerIds: payload.workers.map(w => w.id),
        requestedWorkerId,
        now,
        workerHours,
    });
    const slot = slots.find(s => s.time === input.time);
    if (!slot || !slot.available) throw new PublicBookingError('This time slot is no longer available', 409);

    const newStatus = statusAfterClientReschedule(row.status);
    const endTime = toTimeString(toMinutes(input.time) + duration);
    const { error } = await admin.from('bookings').update({
        date: input.date, time: input.time, end_time: endTime, status: newStatus, updated_by: 'PUBLIC', updated_at: now.toISOString(),
    }).eq('id', row.id);
    if (error) throw new PublicBookingError(`Could not reschedule: ${error.message}`, 500);

    await admin.from('interaction_history').insert([{
        salon_id: payload.salon.id, entity_type: 'booking', entity_id: row.id, user_code: 'PUBLIC',
        action: 'rescheduled', comment: `Moved by the client from ${row.date} ${String(row.time).slice(0, 5)} to ${input.date} ${input.time}`,
    }]);

    const updated: ManagedBookingRow = { ...row, date: input.date, time: input.time, end_time: endTime, status: newStatus };
    return { booking: toManagedBooking(payload, updated, now), previousDate: row.date, previousTime: String(row.time).slice(0, 5), clientEmail: clientOf(row)?.email || undefined };
}

export const selfServiceMessage = (reason: SelfServiceDenial | undefined, cancellationHours: number): string => {
    switch (reason) {
        case 'past': return 'This appointment has already started or is in the past';
        case 'tooLate': return `Changes must be made at least ${cancellationHours} hours before the appointment. Please call the salon.`;
        case 'status': return 'This appointment can no longer be changed online';
        default: return 'This appointment cannot be changed';
    }
};

// ============================================================
// Waitlist
// ============================================================

export interface PublicWaitlistResult {
    waitlistId: number;
    clientId: number;
    preferredDate: string;
    duration: number;
    totalPrice: number;
    serviceNames: string[];
    addonNames: string[];
    workerName?: string;
}

export async function createPublicWaitlistEntry(
    admin: Admin,
    payload: PublicSalonPayload,
    input: PublicWaitlistRequest,
    now: Date = new Date()
): Promise<PublicWaitlistResult> {
    const { salon, settings } = payload;
    if (!settings.allowOnlineBooking) throw new PublicBookingError('Online booking is disabled for this salon', 403);

    const services = input.serviceIds.map(id => payload.services.find(s => s.id === id));
    if (services.some(s => !s)) throw new PublicBookingError('Unknown service', 400);
    const validServices = services as PublicService[];
    const offeredAddonIds = new Set(validServices.flatMap(s => s.addonIds));
    const addons = input.addonIds.map(id => payload.addons.find(a => a.id === id));
    if (addons.some(a => !a) || input.addonIds.some(id => !offeredAddonIds.has(id))) {
        throw new PublicBookingError('An extra is not available for the selected services', 400);
    }
    const validAddons = addons as PublicAddon[];
    const worker = input.workerId !== undefined ? payload.workers.find(w => w.id === input.workerId) : undefined;
    if (input.workerId !== undefined && !worker) throw new PublicBookingError('Unknown stylist', 400);

    const [y, m, d] = input.preferredDate.split('-').map(Number);
    const wanted = new Date(y, m - 1, d);
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (wanted < today) throw new PublicBookingError('The preferred date is in the past', 400);

    const closure = findServiceClosure(payload, input.serviceIds, input.preferredDate);
    if (closure) throw new PublicBookingError(closureMessage(closure), 400);

    const totals = calculateBookingTotals(validServices, validAddons);
    const clientId = await findOrCreateClient(admin, salon.id, input.client);

    const { data: entry, error } = await admin
        .from('booking_waitlist')
        .insert([{
            salon_id: salon.id,
            client_id: clientId,
            client_name: fullName(input.client.firstName, input.client.lastName),
            client_phone: input.client.phone.trim(),
            client_email: input.client.email ? input.client.email.trim().toLowerCase() : null,
            preferred_date: input.preferredDate,
            worker_id: input.workerId ?? null,
            service_ids: input.serviceIds,
            addon_ids: input.addonIds,
            duration: totals.totalDuration,
            total_price: totals.totalPrice,
            notes: input.notes || null,
            status: 'waiting',
            created_by: 'PUBLIC',
            updated_by: 'PUBLIC',
        }])
        .select('id')
        .single();
    if (error || !entry) throw new PublicBookingError(`Could not join the waitlist: ${error?.message || 'unknown error'}`, 500);

    await admin.from('interaction_history').insert([{
        salon_id: salon.id, entity_type: 'waitlist', entity_id: entry.id, user_code: 'PUBLIC',
        action: 'created', comment: `Waitlist request for ${input.preferredDate} by ${fullName(input.client.firstName, input.client.lastName)}`,
    }]);

    return {
        waitlistId: entry.id,
        clientId,
        preferredDate: input.preferredDate,
        duration: totals.totalDuration,
        totalPrice: totals.totalPrice,
        serviceNames: validServices.map(s => s.name),
        addonNames: validAddons.map(a => a.name),
        workerName: worker?.name,
    };
}
