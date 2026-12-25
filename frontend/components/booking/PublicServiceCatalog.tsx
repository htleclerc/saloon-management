"use client";

import { useMemo, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Clock, Scissors, Search, X } from "lucide-react";
import { useTranslation } from "@/i18n";
import { formatDurationMinutes } from "@/lib/domain/rules/pricingRules";
import { groupCatalog, isLongDescription, searchCatalog, shouldBrowseByCategory, type CatalogCategory, type CatalogGroup, type CatalogService } from "@/lib/domain/rules/catalogRules";

export interface CatalogItem extends CatalogService {
    duration: number;
}

interface PublicServiceCatalogProps<S extends CatalogItem> {
    categories: CatalogCategory[];
    services: S[];
    selectedIds: number[];
    onToggle: (serviceId: number) => void;
    formatMoney: (amount: number) => string;
    /** Extra line under a service (e.g. "not available from ... to ...") */
    renderNotice?: (service: S) => React.ReactNode;
}

/** Search field appears once the catalog is too long to scan */
const SEARCH_THRESHOLD = 6;

/**
 * Service step of the public booking page: categories first, then the services
 * of the chosen category with photo and foldable description (RG-B15).
 */
export default function PublicServiceCatalog<S extends CatalogItem>({ categories, services, selectedIds, onToggle, formatMoney, renderNotice }: PublicServiceCatalogProps<S>) {
    const { t } = useTranslation();

    const groups = useMemo(() => groupCatalog(categories, services, t("publicBooking.otherServices")), [categories, services, t]);
    const browseByCategory = shouldBrowseByCategory(groups);

    // Coming back to this step: reopen the category of the first selected service
    const [activeKey, setActiveKey] = useState<string | null>(() => {
        if (!browseByCategory || selectedIds.length === 0) return null;
        return groups.find(g => g.services.some(s => selectedIds.includes(s.id)))?.key ?? null;
    });
    const [query, setQuery] = useState("");
    const [expanded, setExpanded] = useState<number[]>([]);

    const searching = query.trim().length > 0;
    const matches = useMemo(() => searchCatalog(services, query), [services, query]);
    const selectedIn = (group: CatalogGroup<S>) => group.services.filter(s => selectedIds.includes(s.id)).length;

    const toggleExpanded = (id: number) => setExpanded(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);

    const renderService = (service: S) => {
        const selected = selectedIds.includes(service.id);
        const long = isLongDescription(service.description);
        const open = expanded.includes(service.id);
        return (
            <div
                key={service.id}
                className={`rounded-2xl border-2 bg-white transition-all ${selected ? 'border-[var(--color-primary)] shadow-md' : 'border-gray-100 hover:border-[var(--color-primary-light)]'}`}
                data-testid={`service-card-${service.id}`}
            >
                <button
                    type="button"
                    onClick={() => onToggle(service.id)}
                    aria-pressed={selected}
                    className="w-full text-left p-4 flex items-start gap-3 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]"
                >
                    <span className={`mt-0.5 w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 ${selected ? 'bg-[var(--color-primary)] border-[var(--color-primary)] text-white' : 'border-gray-300'}`}>
                        {selected && <Check className="w-3.5 h-3.5" />}
                    </span>
                    {service.imageUrl && (
                        <img src={service.imageUrl} alt="" loading="lazy" className="w-20 h-20 rounded-xl object-cover shrink-0 bg-gray-100" />
                    )}
                    <span className="flex-1 min-w-0">
                        <span className="flex items-start justify-between gap-3">
                            <span className="font-bold text-gray-900">{service.name}</span>
                            <span className="font-black text-[var(--color-primary)] shrink-0">{formatMoney(service.price)}</span>
                        </span>
                        <span className="text-xs text-gray-500 mt-0.5 flex items-center gap-1"><Clock className="w-3 h-3" /> {formatDurationMinutes(service.duration)}</span>
                        {service.description && (
                            <span className={`text-sm text-gray-600 mt-2 whitespace-pre-line ${long && !open ? 'line-clamp-3' : 'block'}`}>{service.description}</span>
                        )}
                        {renderNotice?.(service)}
                    </span>
                </button>
                {long && (
                    <button
                        type="button"
                        onClick={() => toggleExpanded(service.id)}
                        aria-expanded={open}
                        className={`${service.imageUrl ? 'ml-[8.75rem]' : 'ml-12'} mb-3 -mt-2 text-xs font-bold text-[var(--color-primary)] hover:underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]`}
                    >
                        {open ? t("publicBooking.readLess") : t("publicBooking.readMore")}
                    </button>
                )}
            </div>
        );
    };

    const activeGroup = activeKey && activeKey !== 'all' ? groups.find(g => g.key === activeKey) : undefined;
    const showGrid = browseByCategory && !searching && activeKey === null;
    const listedGroups = searching ? [] : activeGroup ? [activeGroup] : groups;

    return (
        <section className="space-y-5" data-testid="step-services">
            <h2 className="text-lg font-bold text-gray-900">
                {showGrid ? t("publicBooking.chooseCategory") : t("publicBooking.selectServices")}
            </h2>

            {services.length === 0 && <p className="text-gray-500">{t("publicBooking.noServices")}</p>}

            {services.length > SEARCH_THRESHOLD && (
                <label className="relative block">
                    <Search className="w-4 h-4 text-gray-400 absolute left-4 top-1/2 -translate-y-1/2" />
                    <input
                        type="search"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder={t("publicBooking.searchPlaceholder")}
                        aria-label={t("publicBooking.searchPlaceholder")}
                        className="w-full pl-11 pr-10 py-3 rounded-xl border border-gray-200 bg-white font-medium focus:ring-2 focus:ring-[var(--color-primary)] outline-none"
                        data-testid="service-search"
                    />
                    {searching && (
                        <button type="button" onClick={() => setQuery("")} aria-label={t("common.reset")} className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-600 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]">
                            <X className="w-4 h-4" />
                        </button>
                    )}
                </label>
            )}

            {/* Search results across the whole catalog */}
            {searching && (
                <div className="space-y-2" data-testid="search-results">
                    {matches.length === 0
                        ? <p className="text-gray-500">{t("publicBooking.noSearchResult")}</p>
                        : matches.map(renderService)}
                </div>
            )}

            {/* Categories first */}
            {showGrid && (
                <>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3" data-testid="category-grid">
                        {groups.map(group => {
                            const count = selectedIn(group);
                            return (
                                <button
                                    key={group.key}
                                    type="button"
                                    onClick={() => setActiveKey(group.key)}
                                    className={`text-left rounded-2xl border-2 bg-white overflow-hidden transition-all hover:border-[var(--color-primary-light)] hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] ${count > 0 ? 'border-[var(--color-primary)]' : 'border-gray-100'}`}
                                    data-testid={`category-${group.key}`}
                                >
                                    <span className="relative block aspect-[4/3] bg-[var(--color-primary-light)]">
                                        {group.coverUrl
                                            ? <img src={group.coverUrl} alt="" loading="lazy" className="w-full h-full object-cover" />
                                            : <span className="absolute inset-0 flex items-center justify-center text-[var(--color-primary)]"><Scissors className="w-8 h-8" /></span>}
                                        {count > 0 && (
                                            <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-[var(--color-primary)] text-white text-[11px] font-black flex items-center gap-1">
                                                <Check className="w-3 h-3" /> {count}
                                            </span>
                                        )}
                                    </span>
                                    <span className="block p-3">
                                        <span className="font-bold text-gray-900 flex items-center justify-between gap-2">
                                            <span className="truncate">{group.name}</span>
                                            <ChevronRight className="w-4 h-4 text-gray-300 shrink-0" />
                                        </span>
                                        <span className="block text-xs text-gray-500 mt-0.5">
                                            {t("publicBooking.servicesCount", { count: group.services.length })} · {t("publicBooking.fromPrice", { price: formatMoney(group.fromPrice) })}
                                        </span>
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                    <button type="button" onClick={() => setActiveKey('all')} className="text-sm font-bold text-[var(--color-primary)] hover:underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]" data-testid="show-all-services">
                        {t("publicBooking.showAll")}
                    </button>
                </>
            )}

            {/* Services of the chosen category (or the whole catalog) */}
            {!showGrid && !searching && (
                <>
                    {browseByCategory && (
                        <button type="button" onClick={() => setActiveKey(null)} className="text-sm font-bold text-[var(--color-primary)] hover:underline flex items-center gap-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]" data-testid="back-to-categories">
                            <ChevronLeft className="w-4 h-4" /> {t("publicBooking.allCategories")}
                        </button>
                    )}
                    {listedGroups.map(group => (
                        <div key={group.key} className="space-y-2">
                            <h3 className="text-xs font-black uppercase tracking-widest text-gray-400">{group.name}</h3>
                            <div className="space-y-2">{group.services.map(renderService)}</div>
                        </div>
                    ))}
                </>
            )}
        </section>
    );
}
