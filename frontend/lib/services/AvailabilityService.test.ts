import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AvailabilityService } from './AvailabilityService';
import { DataProviderFactory } from '../providers/types';

vi.mock('../providers/types', () => ({
    DataProviderFactory: {
        create: vi.fn()
    }
}));

// 2026-10-19 is a Monday
const nadine = { id: 1, salonId: 1, name: 'Nadine', status: 'Active', isActive: true, weeklySchedule: { Mon: { active: true, start: '10:00', end: '14:00' } } };
const kevine = { id: 2, salonId: 1, name: 'Kevine', status: 'Active', isActive: true };
const gone = { id: 3, salonId: 1, name: 'Ex', status: 'Inactive', isActive: false };

const settings = {
    bookingSlotDuration: 60,
    openingHours: [
        { day: 'monday', isOpen: true, openTime: '09:00', closeTime: '18:00' },
        { day: 'sunday', isOpen: false, openTime: '09:00', closeTime: '18:00' },
    ],
};

describe('AvailabilityService (staff booking page)', () => {
    let service: AvailabilityService;
    let mockProvider: Record<string, ReturnType<typeof vi.fn>>;

    beforeEach(() => {
        vi.clearAllMocks();
        mockProvider = {
            getWorkers: vi.fn().mockResolvedValue([nadine, kevine, gone]),
            getSalonSettings: vi.fn().mockResolvedValue(settings),
            getWorkerTimeOffs: vi.fn().mockResolvedValue([]),
            // Kevine is busy 11:00-12:00; a cancelled booking does not count
            getBookingsByDate: vi.fn().mockResolvedValue([
                { id: 42, salonId: 1, date: '2026-10-19', time: '11:00', duration: 60, status: 'Confirmed', workerIds: [2] },
                { id: 43, salonId: 1, date: '2026-10-19', time: '15:00', duration: 60, status: 'Cancelled', workerIds: [2] },
            ]),
            getBookingWorkers: vi.fn().mockResolvedValue([]),
        };
        (DataProviderFactory.create as ReturnType<typeof vi.fn>).mockReturnValue(mockProvider);
        service = new AvailabilityService();
    });

    const availableTimes = (slots: { time: string; available: boolean }[]) => slots.filter(s => s.available).map(s => s.time);

    it('follows the salon opening hours and slot interval for "any stylist"', async () => {
        const day = await service.getDaySlots(1, { date: '2026-10-19', duration: 60 });
        expect(day.closed).toBe(false);
        expect(day.slots.map(s => s.time)).toEqual(['09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00']);
        // Two stylists: 11:00 still has Nadine free
        expect(availableTimes(day.slots)).toContain('11:00');
        expect(day.workerHours[1]).toMatchObject({ active: true, start: '10:00', end: '14:00' });
        expect(day.workerHours[3]).toBeUndefined();
    });

    it('restricts the times to the chosen stylist hours and bookings', async () => {
        const nadineDay = await service.getDaySlots(1, { date: '2026-10-19', duration: 60, workerIds: [1] });
        expect(availableTimes(nadineDay.slots)).toEqual(['10:00', '11:00', '12:00', '13:00']);

        const kevineDay = await service.getDaySlots(1, { date: '2026-10-19', duration: 60, workerIds: [2] });
        expect(availableTimes(kevineDay.slots)).toEqual(['09:00', '10:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00']);
    });

    it('offers only the times where every stylist of a shared service is free', async () => {
        const day = await service.getDaySlots(1, { date: '2026-10-19', duration: 60, workerIds: [1, 2] });
        expect(availableTimes(day.slots)).toEqual(['10:00', '12:00', '13:00']);
    });

    it('frees the slot of the booking being edited', async () => {
        const day = await service.getDaySlots(1, { date: '2026-10-19', duration: 60, workerIds: [2], excludeBookingId: 42 });
        expect(availableTimes(day.slots)).toContain('11:00');
    });

    it('marks a stylist on approved time off as off, with the reason, and offers nothing for her', async () => {
        mockProvider.getWorkerTimeOffs.mockResolvedValue([{ id: 5, salonId: 1, workerId: 2, startDate: '2026-10-19', endDate: '2026-10-19', reason: 'Holiday', status: 'approved' }]);
        const day = await service.getDaySlots(1, { date: '2026-10-19', duration: 60, workerIds: [2] });
        expect(day.workerHours[2]).toMatchObject({ active: false, timeOff: { reason: 'Holiday' } });
        expect(availableTimes(day.slots)).toEqual([]);
    });

    it('reports a closed salon day and survives a provider without time off support', async () => {
        mockProvider.getWorkerTimeOffs.mockRejectedValue(new Error('relation does not exist'));
        const day = await service.getDaySlots(1, { date: '2026-10-25', duration: 60 });
        expect(day.closed).toBe(true);
        expect(day.slots).toEqual([]);
    });

    it('resolves the team of a booking from the junction table when it is not joined', async () => {
        mockProvider.getBookingsByDate.mockResolvedValue([{ id: 50, salonId: 1, date: '2026-10-19', time: '10:00', duration: 60, status: 'Confirmed' }]);
        mockProvider.getBookingWorkers.mockResolvedValue([{ id: 1, name: 'Nadine' }]);
        const day = await service.getDaySlots(1, { date: '2026-10-19', duration: 60, workerIds: [1] });
        expect(mockProvider.getBookingWorkers).toHaveBeenCalledWith(50);
        expect(availableTimes(day.slots)).toEqual(['11:00', '12:00', '13:00']);
    });
});
