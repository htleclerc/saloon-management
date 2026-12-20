/**
 * Catalog Rules
 *
 * Pure helpers to present a salon's services to a client: categories first,
 * then the services of the chosen category, with search across the whole catalog.
 * Used by the public booking page.
 */

export interface CatalogCategory {
    id: number;
    name: string;
    displayOrder: number;
}

export interface CatalogService {
    id: number;
    categoryId?: number;
    name: string;
    description?: string;
    imageUrl?: string;
    price: number;
}

export interface CatalogGroup<S extends CatalogService> {
    /** Stable key: `c<categoryId>` or `other` for services without an active category */
    key: string;
    categoryId?: number;
    name: string;
    services: S[];
    /** Lowest price of the group, shown as "from ..." on the category card */
    fromPrice: number;
    /** First photo found in the group, used as the category cover */
    coverUrl?: string;
}

export const OTHER_GROUP_KEY = 'other';

/** Lowercase without accents, for tolerant search ("tresses" matches "Tressés") */
export const normalizeSearchText = (value: string): string =>
    value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

const buildGroup = <S extends CatalogService>(key: string, name: string, services: S[], categoryId?: number): CatalogGroup<S> => ({
    key,
    categoryId,
    name,
    services,
    fromPrice: services.reduce((min, s) => Math.min(min, Number(s.price) || 0), Number.POSITIVE_INFINITY),
    coverUrl: services.find(s => !!s.imageUrl)?.imageUrl,
});

/**
 * Group services by category, in category display order then by name.
 * Empty categories are dropped; services whose category is missing or inactive
 * end up in a trailing "other" group.
 */
export const groupCatalog = <S extends CatalogService>(
    categories: CatalogCategory[],
    services: S[],
    otherLabel: string
): CatalogGroup<S>[] => {
    const ordered = [...categories].sort((a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name));
    const known = new Set(ordered.map(c => c.id));

    const groups = ordered
        .map(c => buildGroup(`c${c.id}`, c.name, services.filter(s => s.categoryId === c.id), c.id))
        .filter(g => g.services.length > 0);

    const uncategorized = services.filter(s => s.categoryId === undefined || s.categoryId === null || !known.has(s.categoryId));
    if (uncategorized.length > 0) groups.push(buildGroup(OTHER_GROUP_KEY, otherLabel, uncategorized));

    return groups;
};

/** Categories are shown first only when there is a real choice to make */
export const shouldBrowseByCategory = <S extends CatalogService>(groups: CatalogGroup<S>[]): boolean => groups.length > 1;

/** Services whose name or description contains every word of the query */
export const searchCatalog = <S extends CatalogService>(services: S[], query: string): S[] => {
    const words = normalizeSearchText(query).split(/\s+/).filter(Boolean);
    if (words.length === 0) return services;
    return services.filter(s => {
        const haystack = normalizeSearchText(`${s.name} ${s.description || ''}`);
        return words.every(w => haystack.includes(w));
    });
};

/** Long descriptions (preparation, hair to bring...) are folded behind "Read more" */
export const isLongDescription = (description: string | undefined, maxChars = 160, maxLines = 3): boolean => {
    if (!description) return false;
    return description.length > maxChars || description.split('\n').length > maxLines;
};
