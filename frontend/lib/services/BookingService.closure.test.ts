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

// Locs are paused for the first two weeks of November (RG-B14)
const locs = {
    id: 2, salonId: 1, name: 'Locs retwist', price: 90, duration: 120, isActive: true,
    unavailablePeriods: [{ startDate: '2026-11-01', endDate: '2026-11-14', reason: 'Training' }],
};
const knotless = { id: 1, salonId: 1, name: 'Knotless - Medium', price: 240, duration: 330, isActive: true };

describe('BookingService service closures', () => {
    let service: BookingService;
    let mockProvider: Record<string, ReturnType<typeof vi.fn>>;

    beforeEach(() => {
        vi.clearAllMocks();
        mockProvider = {
            getBookingsByDate: vi.fn().mockResolvedValue([]),
            createBooking: vi.fn().mockImplementation(async (data) => ({ id: 7, ...data })),
            updateBooking: vi.fn().mockImplementation(async (id, data) => ({ id, ...data })),
            getBooking: vi.fn().mockResolvedValue({ id: 7, salonId: 1, date: '2026-10-20', time: '10:00', duration: 120, status: 'Confirmed' }),
            addWorkerToBooking: vi.fn(),
            addServiceToBooking: vi.fn(),
            removeServiceFromBooking: vi.fn(),
            getBookingWorkers: vi.fn().mockResolvedValue([]),
            getBookingServices: vi.fn().mockResolvedValue([locs]),
            getService: vi.fn().mockImplementation(async (id: number) => (id === 2 ? locs : id === 1 ? knotless : null)),
            getSalonSettings: vi.fn().mockResolvedValue({ depositType: 'none', depositValue: 0 }),
            createInteractionHistory: vi.fn(),
        };
        (DataProviderFactory.create as ReturnType<typeof vi.fn>).mockReturnValue(mockProvider);
        service = new BookingService();
    });

    const baseData = { salonId: 1, clientId: 5, time: '10:00', duration: 120, workerIds: [] };

    it('refuses a booking on a date where the service is closed', async () => {
        await expect(
            service.create({ ...baseData, date: '2026-11-05', serviceIds: [2] })
        ).rejects.toThrow(/Locs retwist/);
        expect(mockProvider.createBooking).not.toHaveBeenCalled();
    });

    it('refuses the whole booking when only one of the services is closed', async () => {
        await expect(
            service.create({ ...baseData, date: '2026-11-14', serviceIds: [1, 2] })
        ).rejects.toThrow(/2026-11-14/);
        expect(mockProvider.createBooking).not.toHaveBeenCalled();
    });

    it('accepts the booking the day after the closure ends', async () => {
        await service.create({ ...baseData, date: '2026-11-15', serviceIds: [2] });
        expect(mockProvider.createBooking).toHaveBeenCalledTimes(1);
    });

    it('accepts another service during the closure', async () => {
        await service.create({ ...baseData, date: '2026-11-05', serviceIds: [1] });
        expect(mockProvider.createBooking).toHaveBeenCalledTimes(1);
    });

    it('refuses to move an existing booking into the closure', async () => {
        await expect(service.update(7, { date: '2026-11-03' })).rejects.toThrow(/Locs retwist/);
        expect(mockProvider.updateBooking).not.toHaveBeenCalled();
    });

    it('refuses to switch an existing booking to a service closed on its date', async () => {
        mockProvider.getBooking.mockResolvedValue({ id: 7, salonId: 1, date: '2026-11-05', time: '10:00', duration: 120, status: 'Confirmed' });
        mockProvider.getBookingServices.mockResolvedValue([knotless]);
        await expect(service.update(7, { serviceIds: [2] })).rejects.toThrow(/Locs retwist/);
        expect(mockProvider.updateBooking).not.toHaveBeenCalled();
    });

    it('leaves other updates alone (status, notes) even during a closure', async () => {
        mockProvider.getBooking.mockResolvedValue({ id: 7, salonId: 1, date: '2026-11-05', time: '10:00', duration: 120, status: 'Confirmed' });
        await service.update(7, { notes: 'Bring your own hair' });
        expect(mockProvider.updateBooking).toHaveBeenCalledTimes(1);
    });
});
