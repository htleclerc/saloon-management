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

// 2026-10-19 is a Monday
const nadine = { id: 1, name: 'Nadine', weeklySchedule: { Mon: { active: true, start: '10:00', end: '14:00' } } };
const kevine = { id: 2, name: 'Kevine' };
const workers: Record<number, unknown> = { 1: nadine, 2: kevine };

const settings = { openingHours: [{ day: 'monday', isOpen: true, openTime: '09:00', closeTime: '18:00' }] };
const kevineOff = { id: 5, salonId: 1, workerId: 2, startDate: '2026-10-19', endDate: '2026-10-19', reason: 'Holiday', status: 'approved' };

const baseCreate = { salonId: 1, clientId: 9, serviceIds: [1], date: '2026-10-19', time: '10:00', duration: 60 };

describe('BookingService and stylist working hours', () => {
    let service: BookingService;
    let mockProvider: Record<string, ReturnType<typeof vi.fn>>;

    beforeEach(() => {
        vi.clearAllMocks();
        mockProvider = {
            getWorker: vi.fn().mockImplementation(async (id: number) => workers[id] || null),
            getSalonSettings: vi.fn().mockResolvedValue(settings),
            getWorkerTimeOffs: vi.fn().mockResolvedValue([kevineOff]),
            getBookingsByDate: vi.fn().mockResolvedValue([]),
            getBookingWorkers: vi.fn().mockResolvedValue([]),
            getBooking: vi.fn().mockResolvedValue({ id: 42, salonId: 1, date: '2026-10-19', time: '10:00', duration: 60, status: 'Confirmed', workerIds: [1], primaryWorkerId: 1 }),
            getService: vi.fn().mockResolvedValue({ id: 1, name: 'Braids', price: 100, duration: 60 }),
            createBooking: vi.fn().mockImplementation(async (data) => ({ id: 43, ...data })),
            updateBooking: vi.fn().mockImplementation(async (id, data) => ({ id, ...data })),
            addWorkerToBooking: vi.fn(),
            addServiceToBooking: vi.fn(),
            setBookingWorkers: vi.fn(),
            createInteractionHistory: vi.fn(),
        };
        (DataProviderFactory.create as ReturnType<typeof vi.fn>).mockReturnValue(mockProvider);
        service = new BookingService();
    });

    it('creates a booking inside the stylist hours', async () => {
        const booking = await service.create({ ...baseCreate, workerIds: [1] });
        expect(booking.id).toBe(43);
        expect(mockProvider.createBooking).toHaveBeenCalled();
    });

    it('refuses a booking that ends after the stylist leaves', async () => {
        await expect(service.create({ ...baseCreate, workerIds: [1], time: '13:30' })).rejects.toThrow('Nadine works 10:00-14:00 on 2026-10-19');
        expect(mockProvider.createBooking).not.toHaveBeenCalled();
    });

    it('refuses a stylist on approved time off, naming the reason', async () => {
        await expect(service.create({ ...baseCreate, workerIds: [2] })).rejects.toThrow('Kevine is off on 2026-10-19 (Holiday)');
    });

    it('lets "any stylist" bookings through without a team', async () => {
        await expect(service.create({ ...baseCreate, workerIds: [] })).resolves.toMatchObject({ id: 43 });
        expect(mockProvider.getWorker).not.toHaveBeenCalled();
    });

    it('refuses to add an assistant who is off that day', async () => {
        await expect(service.setWorkers(42, [1, 2])).rejects.toThrow('Kevine is off on 2026-10-19 (Holiday)');
        expect(mockProvider.setBookingWorkers).not.toHaveBeenCalled();
    });

    it('refuses to move an appointment outside the stylist hours, but accepts a note change', async () => {
        await expect(service.update(42, { time: '16:00' })).rejects.toThrow('Nadine works 10:00-14:00 on 2026-10-19');
        expect(mockProvider.updateBooking).not.toHaveBeenCalled();

        await service.update(42, { notes: 'Bring extensions' });
        expect(mockProvider.updateBooking).toHaveBeenCalledTimes(1);
    });

    it('skips the check when the provider cannot describe stylists (legacy mocks)', async () => {
        delete mockProvider.getWorker;
        await expect(service.create({ ...baseCreate, workerIds: [2] })).resolves.toMatchObject({ id: 43 });
    });
});
