import { describe, it, expect, vi, beforeEach } from 'vitest';
import { WaitlistService, canTransitionWaitlistStatus } from './WaitlistService';
import { DataProviderFactory } from '../providers/types';
import type { WaitlistEntry } from '@/types';

vi.mock('../providers/types', () => ({
    DataProviderFactory: {
        create: vi.fn()
    }
}));

const base: WaitlistEntry = {
    id: 1, salonId: 1, clientName: 'Marie Dubois', clientPhone: '+1 555 123 4567', preferredDate: '2026-10-24',
    serviceIds: [10], addonIds: [100], duration: 390, totalPrice: 270, status: 'waiting',
    createdAt: new Date(), updatedAt: new Date(), createdBy: 'PUBLIC', updatedBy: 'PUBLIC',
};

describe('WaitlistService', () => {
    let service: WaitlistService;
    let mockProvider: Record<string, ReturnType<typeof vi.fn>>;

    beforeEach(() => {
        vi.clearAllMocks();
        mockProvider = {
            getWaitlistEntries: vi.fn().mockResolvedValue([
                base,
                { ...base, id: 2, status: 'contacted', preferredDate: '2026-10-25' },
                { ...base, id: 3, status: 'booked', bookingId: 77 },
                { ...base, id: 4, status: 'cancelled' },
            ]),
            getWaitlistEntry: vi.fn().mockResolvedValue(base),
            createWaitlistEntry: vi.fn().mockImplementation(async (data) => ({ ...base, ...data, id: 9 })),
            updateWaitlistEntry: vi.fn().mockImplementation(async (id, data) => ({ ...base, ...data, id })),
            deleteWaitlistEntry: vi.fn(),
            createInteractionHistory: vi.fn(),
        };
        (DataProviderFactory.create as ReturnType<typeof vi.fn>).mockReturnValue(mockProvider);
        service = new WaitlistService();
    });

    it('lists only open entries by default', async () => {
        const open = await service.getAll(1);
        expect(open.map(e => e.id)).toEqual([1, 2]);
        const all = await service.getAll(1, { includeClosed: true });
        expect(all).toHaveLength(4);
    });

    it('creates a validated entry with audit fields', async () => {
        const entry = await service.create({
            salonId: 1, clientName: 'Nadine', clientPhone: '+1 555 000 1111', preferredDate: '2026-11-02',
            serviceIds: [10], addonIds: [], duration: 330, totalPrice: 240,
        });
        expect(mockProvider.createWaitlistEntry).toHaveBeenCalledWith(expect.objectContaining({ clientName: 'Nadine', createdBy: 'SYSTEM', updatedBy: 'SYSTEM' }));
        expect(entry.id).toBe(9);
        expect(mockProvider.createInteractionHistory).toHaveBeenCalledWith(expect.objectContaining({ entityType: 'waitlist', action: 'created' }));
    });

    it('rejects an entry without service', async () => {
        await expect(service.create({
            salonId: 1, clientName: 'Nadine', clientPhone: '+1 555 000 1111', preferredDate: '2026-11-02',
            serviceIds: [], addonIds: [], duration: 0, totalPrice: 0,
        })).rejects.toThrow('Select at least one service');
    });

    it('marks an entry as booked with the booking id', async () => {
        const entry = await service.updateStatus(1, 'booked', 77);
        expect(mockProvider.updateWaitlistEntry).toHaveBeenCalledWith(1, expect.objectContaining({ status: 'booked', bookingId: 77 }));
        expect(entry.status).toBe('booked');
    });

    it('refuses to mark as booked without a booking', async () => {
        await expect(service.updateStatus(1, 'booked')).rejects.toThrow('A booking is required');
    });

    it('refuses to reopen a booked entry', async () => {
        mockProvider.getWaitlistEntry.mockResolvedValue({ ...base, status: 'booked', bookingId: 77 });
        await expect(service.updateStatus(1, 'waiting')).rejects.toThrow('Cannot move a waitlist entry from booked to waiting');
    });

    it('exposes the transition table', () => {
        expect(canTransitionWaitlistStatus('waiting', 'contacted')).toBe(true);
        expect(canTransitionWaitlistStatus('cancelled', 'waiting')).toBe(true);
        expect(canTransitionWaitlistStatus('booked', 'cancelled')).toBe(false);
        expect(canTransitionWaitlistStatus('contacted', 'contacted')).toBe(true);
    });
});
