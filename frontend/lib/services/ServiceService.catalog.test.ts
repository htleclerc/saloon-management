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
});
