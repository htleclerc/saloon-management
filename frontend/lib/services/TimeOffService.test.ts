import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TimeOffService } from './TimeOffService';
import { DataProviderFactory } from '../providers/types';
import type { WorkerTimeOff } from '@/types';

vi.mock('../providers/types', () => ({
    DataProviderFactory: {
        create: vi.fn()
    }
}));

const base: WorkerTimeOff = {
    id: 1, salonId: 1, workerId: 1, startDate: '2026-10-20', endDate: '2026-10-22', reason: 'Holiday', status: 'approved',
    createdAt: new Date(), updatedAt: new Date(), createdBy: 'ADM', updatedBy: 'ADM',
};

describe('TimeOffService', () => {
    let service: TimeOffService;
    let mockProvider: Record<string, ReturnType<typeof vi.fn>>;

    beforeEach(() => {
        vi.clearAllMocks();
        mockProvider = {
            getWorkerTimeOffs: vi.fn().mockResolvedValue([]),
            getWorkerTimeOff: vi.fn().mockResolvedValue(base),
            createWorkerTimeOff: vi.fn().mockImplementation(async (data) => ({ ...base, ...data, id: 9 })),
            updateWorkerTimeOff: vi.fn().mockImplementation(async (id, data) => ({ ...base, ...data, id })),
            deleteWorkerTimeOff: vi.fn(),
            createInteractionHistory: vi.fn(),
        };
        (DataProviderFactory.create as ReturnType<typeof vi.fn>).mockReturnValue(mockProvider);
        service = new TimeOffService();
    });

    it('records a manager entry as approved and a stylist request as pending', async () => {
        const added = await service.create({ salonId: 1, workerId: 1, startDate: '2026-11-02', endDate: '2026-11-03', reason: 'Trip' });
        expect(added.status).toBe('approved');
        expect(mockProvider.createWorkerTimeOff).toHaveBeenCalledWith(expect.objectContaining({ status: 'approved', createdBy: 'SYSTEM' }));

        const requested = await service.create({ salonId: 1, workerId: 1, startDate: '2026-11-02', endDate: '2026-11-03' }, { asRequest: true });
        expect(requested.status).toBe('pending');
    });

    it('validates dates and refuses an entry overlapping another one of the stylist', async () => {
        await expect(service.create({ salonId: 1, workerId: 1, startDate: '2026-11-05', endDate: '2026-11-03' })).rejects.toThrow();

        mockProvider.getWorkerTimeOffs.mockResolvedValue([base]);
        await expect(service.create({ salonId: 1, workerId: 1, startDate: '2026-10-22', endDate: '2026-10-25' })).rejects.toThrow('overlaps');
        expect(mockProvider.createWorkerTimeOff).not.toHaveBeenCalled();
    });

    it('approves a pending request, notifies the stylist and refuses impossible transitions', async () => {
        mockProvider.getWorkerTimeOff.mockResolvedValue({ ...base, status: 'pending' });
        const notify = vi.fn().mockResolvedValue(undefined);

        const approved = await service.decide(1, { status: 'approved' }, notify);
        expect(approved.status).toBe('approved');
        expect(mockProvider.updateWorkerTimeOff).toHaveBeenCalledWith(1, expect.objectContaining({ status: 'approved' }));
        expect(notify).toHaveBeenCalledWith(expect.objectContaining({ status: 'approved' }));

        mockProvider.getWorkerTimeOff.mockResolvedValue({ ...base, status: 'approved' });
        await expect(service.decide(1, { status: 'approved' })).rejects.toThrow('Cannot move');
        const rejected = await service.decide(1, { status: 'rejected', decisionNote: 'Too busy' });
        expect(rejected.decisionNote).toBe('Too busy');
    });

    it('does not approve a request that now overlaps an approved entry, and survives a failing notifier', async () => {
        mockProvider.getWorkerTimeOff.mockResolvedValue({ ...base, id: 2, status: 'pending', startDate: '2026-10-22', endDate: '2026-10-23' });
        mockProvider.getWorkerTimeOffs.mockResolvedValue([base]);
        await expect(service.decide(2, { status: 'approved' })).rejects.toThrow('overlaps an approved entry');

        mockProvider.getWorkerTimeOffs.mockResolvedValue([]);
        const failing = vi.fn().mockRejectedValue(new Error('boom'));
        await expect(service.decide(2, { status: 'approved' }, failing)).resolves.toMatchObject({ status: 'approved' });
    });

    it('returns approved entries of a range, with pending ones on request', async () => {
        mockProvider.getWorkerTimeOffs.mockResolvedValue([base, { ...base, id: 2, status: 'pending' }, { ...base, id: 3, status: 'rejected' }]);
        expect((await service.getForRange(1, '2026-10-19', '2026-10-25')).map(e => e.id)).toEqual([1]);
        expect((await service.getForRange(1, '2026-10-19', '2026-10-25', { includePending: true })).map(e => e.id)).toEqual([1, 2]);
        expect(mockProvider.getWorkerTimeOffs).toHaveBeenCalledWith(1, { from: '2026-10-19', to: '2026-10-25' });
    });

    it('removes an entry and logs it', async () => {
        await service.remove(1);
        expect(mockProvider.deleteWorkerTimeOff).toHaveBeenCalledWith(1);
        expect(mockProvider.createInteractionHistory).toHaveBeenCalled();
    });
});
