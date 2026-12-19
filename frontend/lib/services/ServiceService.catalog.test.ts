import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ServiceService } from './ServiceService';
import { DataProviderFactory } from '../providers/types';

vi.mock('../providers/types', () => ({
    DataProviderFactory: {
        create: vi.fn()
    }
}));

const knotless = { id: 5, salonId: 1, name: 'Knotless - Medium', price: 240, duration: 330, isActive: true };

describe('ServiceService catalog fields', () => {
    let service: ServiceService;
    let mockProvider: Record<string, ReturnType<typeof vi.fn>>;

    beforeEach(() => {
        vi.clearAllMocks();
        mockProvider = {
            getService: vi.fn().mockResolvedValue(knotless),
            createService: vi.fn().mockImplementation(async (data) => ({ id: 30, ...data })),
            updateService: vi.fn().mockImplementation(async (id, data) => ({ ...knotless, ...data, id })),
            createInteractionHistory: vi.fn(),
        };
        (DataProviderFactory.create as ReturnType<typeof vi.fn>).mockReturnValue(mockProvider);
        service = new ServiceService();
    });

    describe('cover photo', () => {
        it('stores the photo link on creation', async () => {
            const created = await service.create({ ...knotless, imageUrl: 'https://cdn.example.com/knotless.jpg' });
            expect(mockProvider.createService).toHaveBeenCalledWith(expect.objectContaining({ imageUrl: 'https://cdn.example.com/knotless.jpg' }));
            expect(created.imageUrl).toBe('https://cdn.example.com/knotless.jpg');
        });

        it('accepts a data URI (local demo upload) and an empty value to remove the photo', async () => {
            await service.update(5, { imageUrl: 'data:image/jpeg;base64,AAAA' });
            await service.update(5, { imageUrl: '' });
            expect(mockProvider.updateService).toHaveBeenLastCalledWith(5, expect.objectContaining({ imageUrl: '' }));
        });

        it('rejects a link that is not an image address', async () => {
            await expect(service.update(5, { imageUrl: 'javascript:alert(1)' })).rejects.toThrow('Photo must be an image link');
            expect(mockProvider.updateService).not.toHaveBeenCalled();
        });
    });

    describe('unavailable periods (RG-B14)', () => {
        it('stores the periods on creation and on update', async () => {
            const periods = [{ startDate: '2026-11-01', endDate: '2026-11-14', reason: 'Training' }];
            await service.create({ ...knotless, unavailablePeriods: periods });
            expect(mockProvider.createService).toHaveBeenCalledWith(expect.objectContaining({ unavailablePeriods: periods }));

            await service.update(5, { unavailablePeriods: [{ startDate: '2026-12-24', endDate: '2026-12-24' }] });
            expect(mockProvider.updateService).toHaveBeenLastCalledWith(5, expect.objectContaining({
                unavailablePeriods: [{ startDate: '2026-12-24', endDate: '2026-12-24' }],
            }));
        });

        it('clears the periods with an empty list', async () => {
            await service.update(5, { unavailablePeriods: [] });
            expect(mockProvider.updateService).toHaveBeenLastCalledWith(5, expect.objectContaining({ unavailablePeriods: [] }));
        });

        it('rejects a period that ends before it starts', async () => {
            await expect(
                service.update(5, { unavailablePeriods: [{ startDate: '2026-11-14', endDate: '2026-11-01' }] })
            ).rejects.toThrow('The end date must be on or after the start date');
            expect(mockProvider.updateService).not.toHaveBeenCalled();
        });

        it('rejects a date that is not a calendar day', async () => {
            await expect(
                service.update(5, { unavailablePeriods: [{ startDate: 'next week', endDate: '2026-11-01' }] })
            ).rejects.toThrow();
            expect(mockProvider.updateService).not.toHaveBeenCalled();
        });
    });
});
