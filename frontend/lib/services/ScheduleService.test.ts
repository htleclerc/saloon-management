import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ScheduleService } from './ScheduleService';
import { DataProviderFactory } from '../providers/types';

vi.mock('../providers/types', () => ({
    DataProviderFactory: {
        create: vi.fn()
    }
}));

const nadine = { id: 1, salonId: 1, name: 'Nadine', userId: 10, email: 'nadine@salon.com', status: 'Active', isActive: true, weeklySchedule: { Mon: { active: true, start: '10:00', end: '19:00' } } };
const kevine = { id: 2, salonId: 1, name: 'Kevine', status: 'Active', isActive: true };
const gone = { id: 3, salonId: 1, name: 'Ex', status: 'Inactive', isActive: false };

// 2026-10-19 is a Monday
const bookings = [
    { id: 42, salonId: 1, date: '2026-10-19', time: '10:00', duration: 120, status: 'Confirmed', workerIds: [1], primaryWorkerId: 1, clientName: 'Marie' },
    { id: 43, salonId: 1, date: '2026-10-19', time: '14:00', duration: 60, status: 'Pending', workerIds: [1, 2], primaryWorkerId: 2, clientName: 'Awa' },
    { id: 44, salonId: 1, date: '2026-10-21', time: '09:00', duration: 60, status: 'Cancelled', workerIds: [2], clientName: 'Nope' },
    { id: 45, salonId: 1, date: '2026-10-27', time: '09:00', duration: 60, status: 'Confirmed', workerIds: [2], clientName: 'Next week' },
];

describe('ScheduleService', () => {
    let service: ScheduleService;
    let mockProvider: Record<string, ReturnType<typeof vi.fn>>;

    beforeEach(() => {
        vi.clearAllMocks();
        mockProvider = {
            getWorkers: vi.fn().mockResolvedValue([nadine, kevine, gone]),
            getWorker: vi.fn().mockImplementation(async (id: number) => [nadine, kevine].find(w => w.id === id) || null),
            // The local provider ignores filters: return everything
            getBookings: vi.fn().mockResolvedValue({ data: bookings, total: bookings.length, page: 1, perPage: 1000, totalPages: 1 }),
            getSalonSettings: vi.fn().mockResolvedValue({ openingHours: [{ day: 'Monday', isOpen: true, openTime: '09:00', closeTime: '18:00' }] }),
            getWorkerTimeOffs: vi.fn().mockResolvedValue([{ id: 5, salonId: 1, workerId: 2, startDate: '2026-10-20', endDate: '2026-10-21', reason: 'Holiday', status: 'approved' }]),
        };
        (DataProviderFactory.create as ReturnType<typeof vi.fn>).mockReturnValue(mockProvider);
        service = new ScheduleService();
    });

    it('builds the day timeline for active stylists only, with real bookings', async () => {
        const day = await service.getDaySchedule(1, '2026-10-19');
        expect(day.workers.map(w => w.workerId)).toEqual([1, 2]);
        const nadineDay = day.workers[0];
        expect(nadineDay.hours).toEqual({ active: true, start: '10:00', end: '19:00' });
        expect(nadineDay.blocks.map(b => b.bookingId)).toEqual([42, 43]);
        expect(nadineDay.blocks[1].isPrimary).toBe(false);
        expect(nadineDay.blocks[1].sharedWithIds).toEqual([2]);
        // Kevine falls back to salon opening hours
        expect(day.workers[1].hours).toEqual({ active: true, start: '09:00', end: '18:00' });
        expect(mockProvider.getBookings).toHaveBeenCalledWith(1, { startDate: '2026-10-19', endDate: '2026-10-19', isActive: true }, { page: 1, perPage: 1000 });
    });

    it('builds the week grid from any date of the week and ignores other weeks and cancelled bookings', async () => {
        const week = await service.getWeekSchedule(1, '2026-10-22');
        expect(week.weekStart).toBe('2026-10-19');
        expect(week.days).toHaveLength(7);
        expect(week.workers.map(w => w.id)).toEqual([1, 2]);
        expect(week.byWorker[2]['2026-10-19'].blocks).toHaveLength(1);
        expect(week.byWorker[2]['2026-10-21'].blocks).toHaveLength(0);
        // Kevine is on approved time off on the 20th and 21st
        expect(week.byWorker[2]['2026-10-20'].hours.active).toBe(false);
        expect(week.byWorker[2]['2026-10-20'].hours.timeOff?.reason).toBe('Holiday');
        expect(week.byWorker[2]['2026-10-22'].hours.active).toBe(true);
        expect(mockProvider.getWorkerTimeOffs).toHaveBeenCalledWith(1, { from: '2026-10-19', to: '2026-10-25', status: 'approved' });
        expect(week.byWorker[2]['2026-10-25'].blocks).toHaveLength(0);
        expect(mockProvider.getBookings).toHaveBeenCalledWith(1, expect.objectContaining({ startDate: '2026-10-19', endDate: '2026-10-25' }), expect.anything());
    });

    it('returns one stylist week with totals, or null for an unknown stylist', async () => {
        const mine = await service.getWorkerWeekSchedule(1, 1, '2026-10-19');
        expect(mine?.worker.name).toBe('Nadine');
        expect(mine?.days).toHaveLength(7);
        expect(mine?.totalBookings).toBe(2);
        expect(mine?.totalBookedMinutes).toBe(180);
        expect(await service.getWorkerWeekSchedule(1, 99, '2026-10-19')).toBeNull();
    });

    it('finds the stylist of a user by link, then e-mail, then session worker id', async () => {
        expect((await service.findWorkerForUser(1, { id: 10 }))?.id).toBe(1);
        expect((await service.findWorkerForUser(1, { id: 55, email: 'NADINE@salon.com' }))?.id).toBe(1);
        expect((await service.findWorkerForUser(1, { id: 55, workerId: 2 }))?.id).toBe(2);
        expect(await service.findWorkerForUser(1, { id: 55 })).toBeNull();
    });
});
