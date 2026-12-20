import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BookingService } from './BookingService';
import { DataProviderFactory } from '../providers/types';

vi.mock('../providers/types', () => ({
    DataProviderFactory: {
        create: vi.fn()
    }
}));

vi.mock('@/lib/validators', () => ({
    BookingCreateSchema: {
        parse: vi.fn()
    }
}));

// Nadine (1) was booked first, Kevine (2) helps on a long knotless style
const sharedBooking = {
    id: 42, salonId: 1, date: '2026-10-20', time: '09:00', duration: 480, status: 'Confirmed',
    workerIds: [2, 1], primaryWorkerId: 1, totalPrice: 270,
};

describe('BookingService revenue split (RG-B09)', () => {
    let service: BookingService;
    let mockProvider: Record<string, ReturnType<typeof vi.fn>>;

    beforeEach(() => {
        vi.clearAllMocks();
        mockProvider = {
            getBooking: vi.fn().mockResolvedValue(sharedBooking),
            getBookingsByDate: vi.fn().mockResolvedValue([sharedBooking]),
            getBookingWorkers: vi.fn().mockResolvedValue([]),
            setBookingWorkers: vi.fn(),
            setBookingWorkerShares: vi.fn(),
            updateBooking: vi.fn().mockImplementation(async (id, data) => ({ ...sharedBooking, ...data, id })),
            createInteractionHistory: vi.fn(),
        };
        (DataProviderFactory.create as ReturnType<typeof vi.fn>).mockReturnValue(mockProvider);
        service = new BookingService();
    });

    describe('getWorkerShares', () => {
        it('splits equally by default, primary stylist first', async () => {
            expect(await service.getWorkerShares(42)).toEqual([
                { workerId: 1, percentage: 50 },
                { workerId: 2, percentage: 50 },
            ]);
        });

        it('returns the split entered by the manager', async () => {
            mockProvider.getBooking.mockResolvedValue({ ...sharedBooking, workerShares: [{ workerId: 2, percentage: 35 }, { workerId: 1, percentage: 65 }] });
            expect(await service.getWorkerShares(42)).toEqual([
                { workerId: 1, percentage: 65 },
                { workerId: 2, percentage: 35 },
            ]);
        });

        it('goes back to equal shares when the stored split no longer matches the team', async () => {
            mockProvider.getBooking.mockResolvedValue({ ...sharedBooking, workerIds: [1, 2, 3], workerShares: [{ workerId: 1, percentage: 65 }, { workerId: 2, percentage: 35 }] });
            const shares = await service.getWorkerShares(42);
            expect(shares.map(s => s.percentage)).toEqual([33.34, 33.33, 33.33]);
        });
    });

    describe('setWorkerShares', () => {
        it('stores the percentages of the manager and records them in the audit trail', async () => {
            const updated = await service.setWorkerShares(42, [{ workerId: 2, percentage: 40 }, { workerId: 1, percentage: 60 }]);

            const expected = [{ workerId: 1, percentage: 60 }, { workerId: 2, percentage: 40 }];
            expect(mockProvider.setBookingWorkerShares).toHaveBeenCalledWith(42, expected);
            expect(updated.workerShares).toEqual(expected);
            expect(mockProvider.createInteractionHistory).toHaveBeenCalledWith(expect.objectContaining({
                action: 'revenue_split_updated', comment: 'Revenue split: 60% / 40%',
            }));
        });

        it('rounds the percentages to two decimals', async () => {
            await service.setWorkerShares(42, [{ workerId: 1, percentage: 66.666 }, { workerId: 2, percentage: 33.334 }]);
            expect(mockProvider.setBookingWorkerShares).toHaveBeenCalledWith(42, [
                { workerId: 1, percentage: 66.67 },
                { workerId: 2, percentage: 33.33 },
            ]);
        });

        it('refuses shares that do not add up to 100', async () => {
            await expect(
                service.setWorkerShares(42, [{ workerId: 1, percentage: 60 }, { workerId: 2, percentage: 30 }])
            ).rejects.toThrow('The shares must add up to 100%');
            expect(mockProvider.setBookingWorkerShares).not.toHaveBeenCalled();
        });

        it('refuses a stylist who is not on the booking', async () => {
            await expect(
                service.setWorkerShares(42, [{ workerId: 1, percentage: 50 }, { workerId: 9, percentage: 50 }])
            ).rejects.toThrow(/exactly once/);
            expect(mockProvider.setBookingWorkerShares).not.toHaveBeenCalled();
        });

        it('refuses a split on a booking with a single stylist', async () => {
            mockProvider.getBooking.mockResolvedValue({ ...sharedBooking, workerIds: [1] });
            await expect(service.setWorkerShares(42, [{ workerId: 1, percentage: 100 }])).rejects.toThrow(/several stylists/);
        });

        it('goes back to the equal split with an empty list', async () => {
            mockProvider.getBooking.mockResolvedValue({ ...sharedBooking, workerShares: [{ workerId: 1, percentage: 60 }, { workerId: 2, percentage: 40 }] });
            const updated = await service.setWorkerShares(42, []);
            expect(mockProvider.setBookingWorkerShares).toHaveBeenCalledWith(42, []);
            expect(updated.workerShares).toBeUndefined();
        });
    });

    describe('team changes', () => {
        const custom = [{ workerId: 1, percentage: 60 }, { workerId: 2, percentage: 40 }];

        it('keeps the split when only the primary stylist changes', async () => {
            mockProvider.getBooking.mockResolvedValue({ ...sharedBooking, workerShares: custom });
            const updated = await service.setWorkers(42, [1, 2], 2);
            expect(mockProvider.setBookingWorkers).toHaveBeenCalledWith(42, [1, 2], 2);
            expect(mockProvider.setBookingWorkerShares).toHaveBeenCalledWith(42, custom);
            expect(updated.workerShares).toEqual(custom);
        });

        it('drops the split when a stylist is added: it no longer covers the team', async () => {
            mockProvider.getBooking.mockResolvedValue({ ...sharedBooking, workerShares: custom });
            const updated = await service.setWorkers(42, [1, 2, 3]);
            expect(mockProvider.setBookingWorkerShares).not.toHaveBeenCalled();
            expect(updated.workerShares).toBeUndefined();
        });

        it('drops the split when a stylist is removed', async () => {
            mockProvider.getBooking.mockResolvedValue({ ...sharedBooking, workerShares: custom });
            const updated = await service.setWorkers(42, [1]);
            expect(mockProvider.setBookingWorkerShares).not.toHaveBeenCalled();
            expect(updated.workerShares).toBeUndefined();
        });

        it('keeps the split when an edit of the booking sends the same team again', async () => {
            mockProvider.getBooking.mockResolvedValue({ ...sharedBooking, workerShares: custom });
            const updated = await service.update(42, { notes: 'Bring your own hair', workerIds: [2, 1], primaryWorkerId: 1 });
            expect(mockProvider.setBookingWorkerShares).toHaveBeenCalledWith(42, custom);
            expect(updated.workerShares).toEqual(custom);
        });
    });
});
