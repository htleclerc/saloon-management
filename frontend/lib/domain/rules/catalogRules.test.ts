import { describe, it, expect } from 'vitest';
import { groupCatalog, isLongDescription, normalizeSearchText, searchCatalog, shouldBrowseByCategory, OTHER_GROUP_KEY } from './catalogRules';
import { fitWithin } from '@/lib/utils/imageResize';

const categories = [
    { id: 2, name: 'Knotless', displayOrder: 2 },
    { id: 1, name: 'Box braids', displayOrder: 1 },
    { id: 3, name: 'Kids', displayOrder: 3 },
];

const services = [
    { id: 10, categoryId: 2, name: 'Knotless - Medium', description: 'Hair must be freshly washed.', price: 240 },
    { id: 11, categoryId: 2, name: 'Knotless - Large', price: 180, imageUrl: 'https://cdn.test/knotless-large.jpg' },
    { id: 12, categoryId: 1, name: 'Box braids - Small', price: 300 },
    { id: 13, categoryId: 99, name: 'Touch up', price: 60 },
    { id: 14, name: 'Tressés enfant', description: 'Coiffure protectrice', price: 80 },
];

describe('catalogRules', () => {
    describe('groupCatalog', () => {
        it('orders groups by category display order and drops empty categories', () => {
            const groups = groupCatalog(categories, services, 'Other services');
            expect(groups.map(g => g.name)).toEqual(['Box braids', 'Knotless', 'Other services']);
            expect(groups.map(g => g.key)).toEqual(['c1', 'c2', OTHER_GROUP_KEY]);
        });

        it('puts services without a known category in the trailing group', () => {
            const other = groupCatalog(categories, services, 'Other services').find(g => g.key === OTHER_GROUP_KEY);
            expect(other?.services.map(s => s.id)).toEqual([13, 14]);
        });

        it('exposes the lowest price and the first photo of each group', () => {
            const knotless = groupCatalog(categories, services, 'Other').find(g => g.key === 'c2');
            expect(knotless?.fromPrice).toBe(180);
            expect(knotless?.coverUrl).toBe('https://cdn.test/knotless-large.jpg');
            const box = groupCatalog(categories, services, 'Other').find(g => g.key === 'c1');
            expect(box?.coverUrl).toBeUndefined();
        });

        it('returns no group for an empty catalog', () => {
            expect(groupCatalog(categories, [], 'Other')).toEqual([]);
        });
    });

    describe('shouldBrowseByCategory', () => {
        it('is false when every service is in the same group', () => {
            const groups = groupCatalog(categories, services.filter(s => s.categoryId === 2), 'Other');
            expect(shouldBrowseByCategory(groups)).toBe(false);
        });

        it('is true as soon as there are two groups', () => {
            expect(shouldBrowseByCategory(groupCatalog(categories, services, 'Other'))).toBe(true);
        });
    });

    describe('searchCatalog', () => {
        it('returns everything for an empty query', () => {
            expect(searchCatalog(services, '   ')).toHaveLength(services.length);
        });

        it('matches on name, ignoring case and accents', () => {
            expect(searchCatalog(services, 'tresses').map(s => s.id)).toEqual([14]);
            expect(searchCatalog(services, 'KNOTLESS').map(s => s.id)).toEqual([10, 11]);
        });

        it('matches on description and requires every word', () => {
            expect(searchCatalog(services, 'washed').map(s => s.id)).toEqual([10]);
            expect(searchCatalog(services, 'knotless large').map(s => s.id)).toEqual([11]);
            expect(searchCatalog(services, 'knotless jumbo')).toEqual([]);
        });
    });

    describe('normalizeSearchText', () => {
        it('strips accents and case', () => {
            expect(normalizeSearchText('  Tressés Collées ')).toBe('tresses collees');
        });
    });

    describe('isLongDescription', () => {
        it('flags long or multi-line descriptions only', () => {
            expect(isLongDescription(undefined)).toBe(false);
            expect(isLongDescription('Short text')).toBe(false);
            expect(isLongDescription('x'.repeat(161))).toBe(true);
            expect(isLongDescription('a\nb\nc\nd')).toBe(true);
        });
    });
});

describe('fitWithin', () => {
    it('keeps small photos untouched', () => {
        expect(fitWithin(800, 600, 1200)).toEqual({ width: 800, height: 600 });
    });

    it('caps the largest side and keeps the ratio', () => {
        expect(fitWithin(4000, 3000, 1200)).toEqual({ width: 1200, height: 900 });
        expect(fitWithin(3000, 4000, 1200)).toEqual({ width: 900, height: 1200 });
    });
});
