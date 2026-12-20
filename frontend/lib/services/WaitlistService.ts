/**
 * Waitlist Service
 *
 * Clients who asked to be called back for a day with no free slot.
 * Entries are created by the public booking page (server side) or by the salon,
 * then worked by the manager: contacted, booked (linked to a booking) or cancelled.
 */

import { BaseService } from './BaseService';
import type { WaitlistEntry, WaitlistEntryCreateData, WaitlistStatus } from '@/types';
import { WaitlistEntryCreateSchema, WaitlistEntryUpdateSchema } from '@/lib/validators';

/** Allowed status moves for a waitlist entry */
const WAITLIST_TRANSITIONS: Record<WaitlistStatus, WaitlistStatus[]> = {
    waiting: ['contacted', 'booked', 'cancelled'],
    contacted: ['waiting', 'booked', 'cancelled'],
    booked: [],
    cancelled: ['waiting'],
};

export const canTransitionWaitlistStatus = (from: WaitlistStatus, to: WaitlistStatus): boolean =>
    from === to || (WAITLIST_TRANSITIONS[from] || []).includes(to);

export class WaitlistService extends BaseService {
    /** Entries of a salon, oldest preferred date first; open ones by default */
    async getAll(salonId: number, options?: { includeClosed?: boolean; fromDate?: string }): Promise<WaitlistEntry[]> {
        const entries = await this.provider.getWaitlistEntries(salonId, { fromDate: options?.fromDate });
        return options?.includeClosed ? entries : entries.filter(e => e.status === 'waiting' || e.status === 'contacted');
    }

    async getById(id: number): Promise<WaitlistEntry | null> {
        return this.provider.getWaitlistEntry(id);
    }

    /** Entries waiting for a given day (used to alert the salon when a slot frees up) */
    async getForDate(salonId: number, date: string): Promise<WaitlistEntry[]> {
        const entries = await this.provider.getWaitlistEntries(salonId, { status: 'waiting' });
        return entries.filter(e => e.preferredDate === date);
    }

    async create(data: WaitlistEntryCreateData): Promise<WaitlistEntry> {
        WaitlistEntryCreateSchema.parse(data);
        const user = this.getCurrentUser();
        const entry = await this.provider.createWaitlistEntry({ ...data, createdBy: data.createdBy || user, updatedBy: user });
        await this.logInteraction('waitlist', entry.id, 'created', `Waitlist request for ${data.preferredDate}`);
        return entry;
    }

    async updateStatus(id: number, status: WaitlistStatus, bookingId?: number): Promise<WaitlistEntry> {
        WaitlistEntryUpdateSchema.parse({ status, bookingId });
        const current = await this.provider.getWaitlistEntry(id);
        if (!current) throw new Error(`Waitlist entry ${id} not found`);
        if (!canTransitionWaitlistStatus(current.status, status)) {
            throw new Error(`Cannot move a waitlist entry from ${current.status} to ${status}`);
        }
        if (status === 'booked' && bookingId === undefined && current.bookingId === undefined) {
            throw new Error('A booking is required to mark a waitlist entry as booked');
        }
        const updates: Partial<WaitlistEntry> = { status, updatedBy: this.getCurrentUser() };
        if (bookingId !== undefined) updates.bookingId = bookingId;
        const entry = await this.provider.updateWaitlistEntry(id, updates);
        await this.logInteraction('waitlist', id, `status_${status}`, bookingId ? `Booking #${bookingId}` : undefined);
        return entry;
    }

    async updateNotes(id: number, notes: string): Promise<WaitlistEntry> {
        WaitlistEntryUpdateSchema.parse({ notes });
        return this.provider.updateWaitlistEntry(id, { notes, updatedBy: this.getCurrentUser() });
    }

    async remove(id: number): Promise<void> {
        await this.provider.deleteWaitlistEntry(id);
        await this.logInteraction('waitlist', id, 'deleted');
    }
}

export const waitlistService = new WaitlistService();
