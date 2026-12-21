/**
 * Booking Service
 * 
 * Business logic for booking management with conflict detection
 */

import { BaseService } from './BaseService';
import type { Booking, BookingWithRelations, BookingCreateData, BookingFilters, BookingTotals, BookingWorkerShare, SalonWorker, Service, ServiceAddon, PaginatedResponse } from '@/types';
import { BookingCreateSchema } from '@/lib/validators';
import { calculateBookingTotals, buildAddonSnapshots, calculateDeposit } from '@/lib/domain/rules/pricingRules';
import { describeUnavailability, findUnavailableServices } from '@/lib/domain/rules/serviceAvailabilityRules';
import { describeShares, hasCustomShares, orderTeam, resolveBookingShares, validateBookingShares } from '@/lib/domain/rules/revenueSplitRules';
import { describeWorkingIssue, workingIssuesAt } from '@/lib/domain/rules/scheduleRules';

/** Called once per stylist newly added to a booking, with the user code to notify */
export type WorkerAddedNotifier = (payload: { booking: Booking; worker: SalonWorker; userCode: string }) => Promise<void>;

export class BookingService extends BaseService {
    /**
     * Get all bookings for a salon (Paginated)
     */
    async getAll(salonId: number, filters?: BookingFilters): Promise<PaginatedResponse<Booking>> {
        return this.provider.getBookings(salonId, filters);
    }

    /**
     * Get booking by ID
     */
    async getById(id: number): Promise<Booking | null> {
        return this.provider.getBooking(id);
    }

    /**
     * Get booking with all relations loaded
     */
    async getWithRelations(id: number): Promise<BookingWithRelations | null> {
        return this.provider.getBookingWithRelations(id);
    }

    /**
     * Get bookings by date
     */
    async getByDate(salonId: number, date: string): Promise<Booking[]> {
        return this.provider.getBookingsByDate(salonId, date);
    }

    /**
     * Get bookings by client
     */
    async getByClient(clientId: number): Promise<Booking[]> {
        return this.provider.getBookingsByClient(clientId);
    }

    /**
     * Get bookings by worker
     */
    async getByWorker(workerId: number): Promise<Booking[]> {
        return this.provider.getBookingsByWorker(workerId);
    }

    /**
     * Create a new booking
     */
    async create(data: BookingCreateData): Promise<Booking> {
        // Zod validation (covers required fields + serviceIds min(1))
        BookingCreateSchema.parse(data);

        // Check for duplicates (same client, same time)
        const dayBookings = await this.provider.getBookingsByDate(data.salonId, data.date);
        const isDuplicate = dayBookings.some((b: Booking) =>
            b.clientId === data.clientId &&
            b.time?.slice(0, 5) === data.time.slice(0, 5) &&
            b.status !== 'Cancelled'
        );

        if (isDuplicate) {
            throw new Error('A booking for this client at this time already exists.');
        }

        // A service can be closed over a period (season, training...)
        await this.assertServicesBookable(data.serviceIds, data.date);

        // The stylists must be working that day and at that time (hours, time off)
        await this.assertWorkersWorking(data.salonId, data.workerIds || [], data.date, data.time, data.duration);

        // Check for conflicts (worker overlap)
        const hasConflict = await this.checkConflicts(
            data.salonId,
            data.workerIds,
            data.date,
            data.time,
            data.duration
        );

        // Price snapshot and deposit rule (online booking by a client)
        let totalPrice = data.totalPrice;
        let depositAmount = 0;
        if (data.collectDeposit) {
            if (totalPrice === undefined) {
                totalPrice = (await this.computeTotals(data.serviceIds, data.addonIds || [])).totalPrice;
            }
            const settings = await this.provider.getSalonSettings(data.salonId);
            depositAmount = calculateDeposit(totalPrice, settings);
        }
        const depositStatus = depositAmount > 0 ? 'pending' : 'none';

        // Create booking
        const booking = await this.provider.createBooking({
            ...data,
            status: data.status || 'Pending',
            isSensitive: hasConflict,
            totalPrice,
            depositAmount,
            depositStatus
        });

        // Add workers (the first one is the primary stylist, the others assist)
        booking.workerIds = [];
        if (data.workerIds && data.workerIds.length > 0) {
            const uniqueWorkerIds = Array.from(new Set(data.workerIds));
            for (const [index, workerId] of uniqueWorkerIds.entries()) {
                await this.provider.addWorkerToBooking(booking.id, workerId, index === 0);
                booking.workerIds.push(workerId);
            }
            booking.primaryWorkerId = uniqueWorkerIds[0];
        }

        // Add services
        booking.serviceIds = [];
        for (const serviceId of data.serviceIds) {
            await this.provider.addServiceToBooking(booking.id, serviceId);
            booking.serviceIds.push(serviceId);
        }

        // Add-ons: freeze name, price and duration at booking time
        if (data.addonIds && data.addonIds.length > 0) {
            const addons = await this.resolveAddons(data.addonIds);
            const snapshots = buildAddonSnapshots(booking.id, addons);
            await this.provider.setBookingAddons(booking.id, snapshots);
            booking.addonIds = snapshots.map(s => s.addonId);
            booking.addons = snapshots;
        }

        // Log action
        await this.logInteraction('booking', booking.id, 'created', `Booking for ${booking.date} at ${booking.time}`);

        return booking;
    }

    /**
     * Update booking. When `addonIds` is provided the add-on snapshots are rebuilt.
     */
    async update(id: number, data: Partial<Booking>): Promise<Booking> {
        const { addonIds, addons: _ignoredSnapshots, workerIds, primaryWorkerId, serviceIds, ...rest } = data;
        void _ignoredSnapshots;

        // Moving the appointment or changing its services: the services must be open on the target date
        if (rest.date !== undefined || serviceIds !== undefined) {
            const date = rest.date ?? (await this.provider.getBooking(id))?.date;
            const ids = serviceIds ?? (await this.provider.getBookingServices(id)).map(s => s.id);
            if (date) await this.assertServicesBookable(ids, date);
        }

        // Moving the appointment or changing its team: the stylists must be working on the new slot
        if (rest.date !== undefined || rest.time !== undefined || rest.duration !== undefined || workerIds !== undefined) {
            const current = await this.provider.getBooking(id);
            if (current) {
                const team = workerIds ?? current.workerIds ?? [];
                await this.assertWorkersWorking(current.salonId, team, rest.date ?? current.date, rest.time ?? current.time, rest.duration ?? current.duration);
            }
        }

        const booking = await this.provider.updateBooking(id, {
            ...rest,
            updatedBy: this.getCurrentUser()
        });

        // Team and services live in junction tables: sync them explicitly
        if (workerIds !== undefined) {
            const previous = await this.provider.getBooking(id);
            await this.provider.setBookingWorkers(id, workerIds, primaryWorkerId);
            booking.workerIds = Array.from(new Set(workerIds));
            booking.primaryWorkerId = primaryWorkerId && booking.workerIds.includes(primaryWorkerId) ? primaryWorkerId : booking.workerIds[0];
            booking.workerShares = await this.keepSharesIfSameTeam(id, booking.workerIds, previous?.workerShares);
        }
        if (serviceIds !== undefined) {
            await this.syncServices(id, serviceIds);
            booking.serviceIds = Array.from(new Set(serviceIds));
        }

        if (addonIds !== undefined) {
            const resolved = await this.resolveAddons(addonIds);
            const snapshots = buildAddonSnapshots(id, resolved);
            await this.provider.setBookingAddons(id, snapshots);
            booking.addonIds = snapshots.map(s => s.addonId);
            booking.addons = snapshots;
        }

        await this.logInteraction('booking', id, 'updated');

        return booking;
    }

    /**
     * Compute price and duration totals for services and add-ons (by id)
     */
    async computeTotals(serviceIds: number[], addonIds: number[] = []): Promise<BookingTotals> {
        const services: Service[] = [];
        for (const serviceId of Array.from(new Set(serviceIds))) {
            const service = await this.provider.getService(serviceId);
            if (service) services.push(service);
        }
        const addons = await this.resolveAddons(addonIds);
        return calculateBookingTotals(services, addons);
    }

    /**
     * Add-on snapshots stored on a booking
     */
    async getAddons(bookingId: number) {
        return this.provider.getBookingAddons(bookingId);
    }

    /**
     * Replace the team of a booking (shared services). The stylist booked first stays primary
     * unless another primary is given. Newly added stylists must be free on that slot.
     */
    async setWorkers(bookingId: number, workerIds: number[], primaryWorkerId?: number, notify?: WorkerAddedNotifier): Promise<Booking> {
        const booking = await this.provider.getBooking(bookingId);
        if (!booking) throw new Error(`Booking ${bookingId} not found`);

        const unique = Array.from(new Set(workerIds));
        const currentIds = booking.workerIds || [];
        const addedIds = unique.filter(id => !currentIds.includes(id));

        if (addedIds.length > 0) {
            await this.assertWorkersWorking(booking.salonId, addedIds, booking.date, booking.time, booking.duration);
            const busy = await this.findBusyWorkers(booking.salonId, addedIds, booking.date, booking.time, booking.duration, bookingId);
            if (busy.length > 0) {
                const names = busy.map(w => w.name).join(', ');
                throw new Error(`Already booked at this time: ${names}`);
            }
        }

        const primary = primaryWorkerId && unique.includes(primaryWorkerId)
            ? primaryWorkerId
            : (booking.primaryWorkerId && unique.includes(booking.primaryWorkerId) ? booking.primaryWorkerId : unique[0]);

        await this.provider.setBookingWorkers(bookingId, unique, primary);
        // The manager's revenue split survives a change of primary stylist, not a change of team
        const workerShares = await this.keepSharesIfSameTeam(bookingId, unique, booking.workerShares);

        const removedIds = currentIds.filter(id => !unique.includes(id));
        if (addedIds.length > 0) {
            await this.logInteraction('booking', bookingId, 'worker_added', `Workers ${addedIds.join(', ')} added`);
        }
        if (removedIds.length > 0) {
            await this.logInteraction('booking', bookingId, 'worker_removed', `Workers ${removedIds.join(', ')} removed`);
        }

        const updated = await this.provider.getBooking(bookingId);
        const result = updated
            ? { ...updated, workerIds: unique, primaryWorkerId: primary, workerShares }
            : { ...booking, workerIds: unique, primaryWorkerId: primary, workerShares };

        if (notify && addedIds.length > 0) {
            await this.notifyAddedWorkers(result, addedIds, notify);
        }
        return result;
    }

    /**
     * Replacing the team rows drops the stored revenue split: write it back when the
     * team is the same, otherwise the booking returns to the default equal split.
     */
    private async keepSharesIfSameTeam(bookingId: number, workerIds: number[], previous?: BookingWorkerShare[]): Promise<BookingWorkerShare[] | undefined> {
        if (!previous || !hasCustomShares(workerIds, previous)) return undefined;
        await this.provider.setBookingWorkerShares(bookingId, previous);
        return previous;
    }

    /**
     * Revenue split of a shared booking (RG-B09): the percentages entered by the manager,
     * or an equal split when none was entered. The primary stylist comes first.
     */
    async getWorkerShares(bookingId: number): Promise<BookingWorkerShare[]> {
        const booking = await this.provider.getBooking(bookingId);
        if (!booking) throw new Error(`Booking ${bookingId} not found`);
        return resolveBookingShares(orderTeam(booking.workerIds || [], booking.primaryWorkerId), booking.workerShares);
    }

    /**
     * Set the share of revenue of each stylist on a shared booking. The shares must cover
     * the whole team and add up to 100. An empty list goes back to the equal split.
     */
    async setWorkerShares(bookingId: number, shares: BookingWorkerShare[]): Promise<Booking> {
        const booking = await this.provider.getBooking(bookingId);
        if (!booking) throw new Error(`Booking ${bookingId} not found`);

        const team = orderTeam(booking.workerIds || [], booking.primaryWorkerId);
        if (shares.length === 0) {
            await this.provider.setBookingWorkerShares(bookingId, []);
            await this.logInteraction('booking', bookingId, 'revenue_split_reset', 'Revenue split back to equal shares');
            return { ...booking, workerShares: undefined };
        }

        const cleaned = shares.map(s => ({ workerId: s.workerId, percentage: Math.round(Number(s.percentage) * 100) / 100 }));
        const error = validateBookingShares(team, cleaned);
        if (error) throw new Error(error);

        const ordered = resolveBookingShares(team, cleaned);
        await this.provider.setBookingWorkerShares(bookingId, ordered);
        await this.logInteraction('booking', bookingId, 'revenue_split_updated', `Revenue split: ${describeShares(ordered)}`);
        return { ...booking, workerShares: ordered };
    }

    /**
     * Tell newly added stylists they are on a booking. Only stylists linked to a
     * user account can be notified; failures never break the assignment.
     */
    private async notifyAddedWorkers(booking: Booking, addedIds: number[], notify: WorkerAddedNotifier): Promise<void> {
        for (const workerId of addedIds) {
            try {
                const worker = await this.provider.getWorker(workerId);
                if (!worker?.userId) continue;
                const user = await this.provider.getUser(worker.userId);
                if (!user?.userCode) continue;
                await notify({ booking, worker, userCode: user.userCode });
            } catch (error) {
                console.warn(`Could not notify worker ${workerId} about booking ${booking.id}`, error);
            }
        }
    }

    /**
     * Workers among `workerIds` who already have an overlapping booking on that slot
     */
/**
     * Reject a slot outside the working hours of a stylist, or on a day off (approved
     * time off, rest day). Skipped when the provider cannot describe the stylists.
     */
    private async assertWorkersWorking(salonId: number, workerIds: number[], date: string, time: string, duration: number): Promise<void> {
        const ids = Array.from(new Set(workerIds));
        if (ids.length === 0 || !date || !time) return;
        const provider = this.provider as Partial<typeof this.provider>;
        if (typeof provider.getWorker !== 'function') return;

        const workers: SalonWorker[] = [];
        for (const id of ids) {
            const worker = await provider.getWorker(id);
            if (worker) workers.push(worker);
        }
        const [settings, timeOffs] = await Promise.all([
            typeof provider.getSalonSettings === 'function' ? provider.getSalonSettings(salonId).catch(() => null) : Promise.resolve(null),
            typeof provider.getWorkerTimeOffs === 'function' ? provider.getWorkerTimeOffs(salonId, { from: date, to: date, status: 'approved' }).catch(() => []) : Promise.resolve([]),
        ]);
        const issues = workingIssuesAt(workers, date, time, duration, settings?.openingHours, timeOffs);
        if (issues.length > 0) {
            throw new Error(issues.map(i => describeWorkingIssue(i, date)).join('; '));
        }
    }

    private async findBusyWorkers(
        salonId: number,
        workerIds: number[],
        date: string,
        time: string,
        duration: number,
        excludeBookingId?: number
    ): Promise<SalonWorker[]> {
        const dayBookings = await this.provider.getBookingsByDate(salonId, date);
        const [hours, minutes] = time.split(':').map(Number);
        const startMinutes = hours * 60 + minutes;
        const endMinutes = startMinutes + duration;
        const busy = new Map<number, SalonWorker>();

        for (const other of dayBookings) {
            if (other.id === excludeBookingId) continue;
            if (other.status === 'Cancelled' || other.status === 'Closed') continue;

            const [bHours, bMinutes] = other.time.split(':').map(Number);
            const bStart = bHours * 60 + bMinutes;
            const bEnd = bStart + other.duration;
            const overlap = startMinutes < bEnd && endMinutes > bStart;
            if (!overlap) continue;

            const otherWorkers = await this.provider.getBookingWorkers(other.id);
            for (const w of otherWorkers) {
                if (workerIds.includes(w.id)) busy.set(w.id, w);
            }
        }

        return Array.from(busy.values());
    }

    /**
     * Make the booking_services junction match `serviceIds`
     */
    private async syncServices(bookingId: number, serviceIds: number[]): Promise<void> {
        const unique = Array.from(new Set(serviceIds));
        const current = (await this.provider.getBookingServices(bookingId)).map(s => s.id);
        for (const id of current.filter(id => !unique.includes(id))) {
            await this.provider.removeServiceFromBooking(bookingId, id);
        }
        for (const id of unique.filter(id => !current.includes(id))) {
            await this.provider.addServiceToBooking(bookingId, id);
        }
    }

    /**
     * Record the deposit outcome. A paid deposit confirms a pending booking.
     */
    async markDeposit(id: number, status: 'paid' | 'failed' | 'refunded', reference?: string): Promise<Booking> {
        const current = await this.provider.getBooking(id);
        const updates: Partial<Booking> = {
            depositStatus: status,
            depositReference: reference ?? current?.depositReference,
            updatedBy: this.getCurrentUser()
        };
        if (status === 'paid' && current && (current.status === 'Pending' || current.status === 'Created')) {
            updates.status = 'Confirmed';
        }
        const booking = await this.provider.updateBooking(id, updates);
        await this.logInteraction('booking', id, `deposit_${status}`, reference ? `Reference ${reference}` : undefined);
        return booking;
    }

    /**
     * Reject a date on which one of the services is closed to booking
     */
    private async assertServicesBookable(serviceIds: number[], date: string): Promise<void> {
        const services: Service[] = [];
        for (const serviceId of Array.from(new Set(serviceIds))) {
            const service = await this.provider.getService(serviceId);
            if (service) services.push(service);
        }
        const [blocked] = findUnavailableServices(services, date);
        if (blocked) throw new Error(describeUnavailability(blocked));
    }

    /**
     * Load catalog add-ons by id, rejecting unknown or inactive ones
     */
    private async resolveAddons(addonIds: number[]): Promise<ServiceAddon[]> {
        const addons: ServiceAddon[] = [];
        for (const addonId of Array.from(new Set(addonIds))) {
            const addon = await this.provider.getServiceAddon(addonId);
            if (!addon) throw new Error(`Add-on ${addonId} not found`);
            if (!addon.isActive) throw new Error(`Add-on "${addon.name}" is no longer available`);
            addons.push(addon);
        }
        return addons;
    }

    /**
     * Delete booking
     */
    async delete(id: number): Promise<void> {
        await this.provider.deleteBooking(id);
        await this.logInteraction('booking', id, 'deleted');
    }

    /**
     * Change booking status
     */
    async updateStatus(id: number, status: Booking['status']): Promise<Booking> {
        const booking = await this.provider.updateBooking(id, {
            status,
            updatedBy: this.getCurrentUser()
        });

        await this.logInteraction('booking', id, `status_changed_to_${status}`);

        return booking;
    }

    /**
     * Add worker to booking
     */
    async addWorker(bookingId: number, workerId: number): Promise<void> {
        await this.provider.addWorkerToBooking(bookingId, workerId);
        await this.logInteraction('booking', bookingId, 'worker_added', `Worker ${workerId} added`);
    }

    /**
     * Remove worker from booking
     */
    async removeWorker(bookingId: number, workerId: number): Promise<void> {
        await this.provider.removeWorkerFromBooking(bookingId, workerId);
        await this.logInteraction('booking', bookingId, 'worker_removed', `Worker ${workerId} removed`);
    }

    /**
     * Get workers assigned to booking
     */
    async getWorkers(bookingId: number): Promise<SalonWorker[]> {
        return this.provider.getBookingWorkers(bookingId);
    }

    /**
     * Get services in booking
     */
    async getServices(bookingId: number): Promise<Service[]> {
        return this.provider.getBookingServices(bookingId);
    }

    /**
     * Get booking history
     */
    async getHistory(bookingId: number) {
        return this.provider.getInteractionHistory('booking', bookingId);
    }

    /**
     * Get booking comments
     */
    async getComments(bookingId: number) {
        return this.provider.getComments('booking', bookingId);
    }

    /**
     * Check for booking conflicts
     */
    private async checkConflicts(
        salonId: number,
        workerIds: number[],
        date: string,
        time: string,
        duration: number
    ): Promise<boolean> {
        // Get all bookings for that date
        const dayBookings = await this.provider.getBookingsByDate(salonId, date);

        // Calculate end time
        const [hours, minutes] = time.split(':').map(Number);
        const startMinutes = hours * 60 + minutes;
        const endMinutes = startMinutes + duration;

        // Check each existing booking
        for (const booking of dayBookings) {
            if (booking.status === 'Cancelled' || booking.status === 'Closed') {
                continue;
            }

            // Get workers for this booking
            const bookingWorkers = await this.provider.getBookingWorkers(booking.id);
            const bookingWorkerIds = bookingWorkers.map((w: SalonWorker) => w.id);

            // Check if any worker overlaps
            const hasOverlap = workerIds.some(wId => bookingWorkerIds.includes(wId));
            if (!hasOverlap) continue;

            // Check time overlap
            const [bHours, bMinutes] = booking.time.split(':').map(Number);
            const bStartMinutes = bHours * 60 + bMinutes;
            const bEndMinutes = bStartMinutes + booking.duration;

            const timeOverlap =
                (startMinutes >= bStartMinutes && startMinutes < bEndMinutes) ||
                (endMinutes > bStartMinutes && endMinutes <= bEndMinutes) ||
                (startMinutes <= bStartMinutes && endMinutes >= bEndMinutes);

            if (timeOverlap) {
                return true; // Conflict found
            }
        }

        return false;
    }
}

// Export singleton instance
export const bookingService = new BookingService();
