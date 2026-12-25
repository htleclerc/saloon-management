"use client";

import React, { useRef, useState } from "react";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import {
    Sparkles,
    Clock,
    Euro,
    Trash2,
    CheckCircle,
    Layout,
    Layers,
    ImageIcon,
    Upload,
    CalendarOff,
    Plus
} from "lucide-react";
import { useCurrency } from "@/hooks/useCurrency";
import { useTranslation } from "@/i18n";
import { useAuth } from "@/context/AuthProvider";
import { useToast } from "@/context/ToastProvider";
import { storageService } from "@/lib/services/StorageService";
import { downscaleImage } from "@/lib/utils/imageResize";
import ServiceAddonPicker from "@/components/services/ServiceAddonPicker";
import type { ServiceAddon, ServiceCategory, ServiceUnavailability } from "@/types";

const MAX_PHOTO_SIZE = 8 * 1024 * 1024; // 8 MB before downscaling
const ACCEPTED_PHOTO_TYPES = ["image/png", "image/jpeg", "image/webp"];
const MAX_UNAVAILABLE_PERIODS = 24; // Same limit as the validator

/** Typed payload emitted by the form (prices and durations are numbers, duration in minutes) */
export interface ServiceFormData {
    name: string;
    description: string;
    price: number;
    duration: number;
    categoryId?: number;
    isActive: boolean;
    /** Cover photo URL; empty string when the photo was removed */
    image: string;
    addonIds: number[];
    /** Periods during which the service cannot be booked (inclusive dates) */
    unavailablePeriods: ServiceUnavailability[];
}

interface ServiceFormProps {
    initialData?: Partial<ServiceFormData>;
    mode: "simple" | "advanced";
    onSubmit: (data: ServiceFormData) => void | Promise<void>;
    onCancel: () => void;
    /** Salon categories; when empty the category field is hidden */
    categories?: ServiceCategory[];
    /** Salon add-on catalog; when provided the "extras offered" picker is shown */
    addons?: ServiceAddon[];
    saving?: boolean;
}

interface FormState {
    name: string;
    description: string;
    price: string;
    duration: string;
    categoryId: string;
    isActive: boolean;
    image: string;
    addonIds: number[];
    unavailablePeriods: PeriodRow[];
}

/** One editable closure row (the reason is always a string while editing) */
interface PeriodRow {
    startDate: string;
    endDate: string;
    reason: string;
}

export default function ServiceForm({ initialData, mode, onSubmit, onCancel, categories = [], addons, saving }: ServiceFormProps) {
    const { symbol } = useCurrency();
    const { t } = useTranslation();
    const { activeSalonId } = useAuth();
    const { showToast } = useToast();
    const photoInputRef = useRef<HTMLInputElement>(null);
    const [uploadingPhoto, setUploadingPhoto] = useState(false);
    const [formData, setFormData] = useState<FormState>({
        name: initialData?.name ?? "",
        description: initialData?.description ?? "",
        price: initialData?.price !== undefined ? String(initialData.price) : "",
        duration: initialData?.duration !== undefined ? String(initialData.duration) : "",
        categoryId: initialData?.categoryId !== undefined ? String(initialData.categoryId) : "",
        isActive: initialData?.isActive ?? true,
        image: initialData?.image ?? "",
        addonIds: initialData?.addonIds ?? [],
        unavailablePeriods: (initialData?.unavailablePeriods ?? []).map(p => ({
            startDate: p.startDate,
            endDate: p.endDate,
            reason: p.reason ?? "",
        })),
    });

    const isAdvanced = mode === "advanced";
    const isEdit = !!initialData && initialData.name !== undefined;

    const handlePhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
            if (!ACCEPTED_PHOTO_TYPES.includes(file.type)) {
                showToast(t("common.error"), t("services.photo.invalidType"), "error");
                return;
            }
            if (file.size > MAX_PHOTO_SIZE) {
                showToast(t("common.error"), t("services.photo.tooLarge"), "error");
                return;
            }
            setUploadingPhoto(true);
            const resized = await downscaleImage(file);
            const url = await storageService.uploadImage(resized, "services", `salons/${activeSalonId || "default"}`);
            setFormData(prev => ({ ...prev, image: url }));
        } catch (err) {
            console.error("Service photo upload failed:", err);
            showToast(t("common.error"), t("services.photo.uploadError"), "error");
        } finally {
            setUploadingPhoto(false);
            if (photoInputRef.current) photoInputRef.current.value = "";
        }
    };

    const updatePeriod = (index: number, patch: Partial<PeriodRow>) => {
        setFormData(prev => ({
            ...prev,
            unavailablePeriods: prev.unavailablePeriods.map((row, i) => {
                if (i !== index) return row;
                const next = { ...row, ...patch };
                // Keep the range coherent: a one-day closure is the common case
                if (patch.startDate && (!next.endDate || next.endDate < patch.startDate)) next.endDate = patch.startDate;
                return next;
            }),
        }));
    };

    const addPeriod = () => {
        setFormData(prev => ({
            ...prev,
            unavailablePeriods: [...prev.unavailablePeriods, { startDate: "", endDate: "", reason: "" }],
        }));
    };

    const removePeriod = (index: number) => {
        setFormData(prev => ({
            ...prev,
            unavailablePeriods: prev.unavailablePeriods.filter((_, i) => i !== index),
        }));
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        onSubmit({
            name: formData.name.trim(),
            description: formData.description.trim(),
            price: Number(formData.price) || 0,
            duration: Math.max(0, Math.round(Number(formData.duration) || 0)),
            categoryId: formData.categoryId ? Number(formData.categoryId) : undefined,
            isActive: formData.isActive,
            image: formData.image.trim(),
            addonIds: formData.addonIds,
            unavailablePeriods: formData.unavailablePeriods
                .filter(row => row.startDate && row.endDate)
                .map(row => ({
                    startDate: row.startDate,
                    endDate: row.endDate,
                    ...(row.reason.trim() ? { reason: row.reason.trim() } : {}),
                })),
        });
    };

    return (
        <form onSubmit={handleSubmit} className="space-y-6">
            <Card className="border-none shadow-xl shadow-gray-200/50 bg-white rounded-[2rem] p-8">
                <div className="space-y-8">
                    {/* Mode Header */}
                    <div className="flex items-center justify-between border-b border-gray-100 pb-6">
                        <div className="flex items-center gap-3">
                            <div className={`p-3 rounded-2xl ${isAdvanced ? 'bg-primary-light text-color-primary' : 'bg-blue-100 text-blue-600'}`}>
                                {isAdvanced ? <Sparkles className="w-6 h-6" /> : <Layout className="w-6 h-6" />}
                            </div>
                            <div>
                                <h3 className="text-xl font-bold text-gray-900">
                                    {isAdvanced ? "Advanced Configuration" : "Quick Update"}
                                </h3>
                                <p className="text-sm text-gray-500">
                                    {isAdvanced ? "Detailed service management & media" : "Basic service details for fast updates"}
                                </p>
                            </div>
                        </div>
                        {isAdvanced && (
                            <div className="flex items-center gap-2">
                                <span className="text-xs font-bold text-gray-400 uppercase tracking-widest">{t("common.status")}:</span>
                                <select
                                    className="bg-gray-50 border-none text-sm font-bold rounded-lg px-3 py-1.5 focus:ring-0"
                                    value={formData.isActive ? "active" : "archived"}
                                    onChange={(e) => setFormData({ ...formData, isActive: e.target.value === "active" })}
                                >
                                    <option value="active">{t("common.active")}</option>
                                    <option value="archived">{t("common.archive")}</option>
                                </select>
                            </div>
                        )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                        {/* Always visible: Base fields */}
                        <div className="md:col-span-2 space-y-2">
                            <label className="text-sm font-black text-gray-400 uppercase tracking-widest ml-1">{t("services.name")}</label>
                            <input
                                type="text"
                                placeholder="e.g., Box Braids"
                                className="w-full px-6 py-4 bg-gray-50 border-none rounded-2xl focus:ring-2 focus:ring-primary font-bold text-gray-900 transition-all"
                                value={formData.name}
                                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                required
                                minLength={2}
                            />
                        </div>

                        <div className="space-y-2">
                            <label className="text-sm font-black text-gray-400 uppercase tracking-widest ml-1 flex items-center gap-2">
                                <Euro className="w-4 h-4" />
                                {`${t("services.price")} (${symbol()})`}
                            </label>
                            <input
                                type="number"
                                min={0}
                                step="0.01"
                                placeholder="0.00"
                                className="w-full px-6 py-4 bg-gray-50 border-none rounded-2xl focus:ring-2 focus:ring-primary font-bold text-gray-900 transition-all"
                                value={formData.price}
                                onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                                required
                            />
                        </div>

                        <div className="space-y-2">
                            <label className="text-sm font-black text-gray-400 uppercase tracking-widest ml-1 flex items-center gap-2">
                                <Clock className="w-4 h-4" />
                                {t("services.durationMinutes")}
                            </label>
                            <input
                                type="number"
                                min={5}
                                step={5}
                                placeholder={t("services.durationPlaceholder")}
                                className="w-full px-6 py-4 bg-gray-50 border-none rounded-2xl focus:ring-2 focus:ring-primary font-bold text-gray-900 transition-all"
                                value={formData.duration}
                                onChange={(e) => setFormData({ ...formData, duration: e.target.value })}
                                required
                            />
                        </div>

                        {/* Advanced Fields */}
                        {isAdvanced && (
                            <>
                                {categories.length > 0 && (
                                    <div className="md:col-span-2 space-y-2">
                                        <label className="text-sm font-black text-gray-400 uppercase tracking-widest ml-1">{t("services.category")}</label>
                                        <select
                                            className="w-full px-6 py-4 bg-gray-50 border-none rounded-2xl focus:ring-2 focus:ring-primary font-bold text-gray-900 transition-all appearance-none"
                                            value={formData.categoryId}
                                            onChange={(e) => setFormData({ ...formData, categoryId: e.target.value })}
                                        >
                                            <option value="">—</option>
                                            {categories.map(c => (
                                                <option key={c.id} value={String(c.id)}>{c.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                )}

                                <div className="md:col-span-2 space-y-2">
                                    <label className="text-sm font-black text-gray-400 uppercase tracking-widest ml-1">{t("services.description")}</label>
                                    <textarea
                                        rows={4}
                                        placeholder="Describe the service details, hair to bring, preparation..."
                                        className="w-full px-6 py-4 bg-gray-50 border-none rounded-2xl focus:ring-2 focus:ring-primary font-medium text-gray-700 transition-all"
                                        value={formData.description}
                                        onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                                    />
                                </div>

                                {/* Cover photo shown in the booking catalog */}
                                <div className="md:col-span-2 space-y-4 pt-4" data-testid="service-photo">
                                    <div>
                                        <h4 className="text-sm font-black text-gray-900 border-l-4 border-color-primary pl-3 flex items-center gap-2">
                                            <ImageIcon className="w-4 h-4" /> {t("services.photo.title")}
                                        </h4>
                                        <p className="text-xs text-gray-500 mt-1 pl-4">{t("services.photo.subtitle")}</p>
                                    </div>

                                    <div className="flex flex-col sm:flex-row items-start gap-4">
                                        <div className="w-28 h-28 rounded-2xl overflow-hidden bg-gray-50 border border-gray-100 shrink-0 flex items-center justify-center text-gray-300">
                                            {formData.image
                                                ? <img src={formData.image} className="w-full h-full object-cover" alt={formData.name} />
                                                : <ImageIcon className="w-8 h-8" />}
                                        </div>
                                        <div className="flex-1 w-full space-y-3">
                                            <input
                                                ref={photoInputRef}
                                                type="file"
                                                accept={ACCEPTED_PHOTO_TYPES.join(",")}
                                                className="hidden"
                                                onChange={handlePhotoSelected}
                                                data-testid="service-photo-input"
                                            />
                                            <div className="flex flex-wrap gap-2">
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    disabled={uploadingPhoto}
                                                    onClick={() => photoInputRef.current?.click()}
                                                >
                                                    <Upload className="w-4 h-4" />
                                                    {uploadingPhoto ? t("services.photo.uploading") : formData.image ? t("services.photo.change") : t("services.photo.upload")}
                                                </Button>
                                                {formData.image && (
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="sm"
                                                        onClick={() => setFormData({ ...formData, image: "" })}
                                                    >
                                                        <Trash2 className="w-4 h-4" />
                                                        {t("services.photo.remove")}
                                                    </Button>
                                                )}
                                            </div>
                                            <div className="space-y-1">
                                                <label className="text-xs font-bold text-gray-400 uppercase tracking-widest ml-1" htmlFor="service-photo-url">{t("services.photo.urlLabel")}</label>
                                                <input
                                                    id="service-photo-url"
                                                    type="url"
                                                    placeholder="https://..."
                                                    className="w-full px-4 py-3 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-primary font-medium text-gray-600 transition-all"
                                                    value={formData.image.startsWith("data:") ? "" : formData.image}
                                                    onChange={(e) => setFormData({ ...formData, image: e.target.value })}
                                                />
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {/* Periods during which the service is not offered */}
                                <div className="md:col-span-2 space-y-4 pt-4" data-testid="service-unavailability">
                                    <div>
                                        <h4 className="text-sm font-black text-gray-900 border-l-4 border-color-primary pl-3 flex items-center gap-2">
                                            <CalendarOff className="w-4 h-4" /> {t("services.unavailability.title")}
                                        </h4>
                                        <p className="text-xs text-gray-500 mt-1 pl-4">{t("services.unavailability.subtitle")}</p>
                                    </div>

                                    {formData.unavailablePeriods.length === 0 && (
                                        <p className="text-sm text-gray-400 pl-4">{t("services.unavailability.empty")}</p>
                                    )}

                                    <ul className="space-y-3">
                                        {formData.unavailablePeriods.map((row, index) => (
                                            <li
                                                key={index}
                                                className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_1.5fr_auto] gap-3 items-end bg-gray-50 rounded-2xl p-4"
                                                data-testid={`unavailability-row-${index}`}
                                            >
                                                <div className="space-y-1">
                                                    <label className="text-xs font-bold text-gray-400 uppercase tracking-widest ml-1" htmlFor={`unavailable-start-${index}`}>
                                                        {t("services.unavailability.from")}
                                                    </label>
                                                    <input
                                                        id={`unavailable-start-${index}`}
                                                        type="date"
                                                        required
                                                        className="w-full px-4 py-3 bg-white border border-gray-200 rounded-xl focus:ring-2 focus:ring-primary focus:border-transparent font-medium text-gray-700"
                                                        value={row.startDate}
                                                        onChange={(e) => updatePeriod(index, { startDate: e.target.value })}
                                                    />
                                                </div>
                                                <div className="space-y-1">
                                                    <label className="text-xs font-bold text-gray-400 uppercase tracking-widest ml-1" htmlFor={`unavailable-end-${index}`}>
                                                        {t("services.unavailability.to")}
                                                    </label>
                                                    <input
                                                        id={`unavailable-end-${index}`}
                                                        type="date"
                                                        required
                                                        min={row.startDate || undefined}
                                                        className="w-full px-4 py-3 bg-white border border-gray-200 rounded-xl focus:ring-2 focus:ring-primary focus:border-transparent font-medium text-gray-700"
                                                        value={row.endDate}
                                                        onChange={(e) => updatePeriod(index, { endDate: e.target.value })}
                                                    />
                                                </div>
                                                <div className="space-y-1">
                                                    <label className="text-xs font-bold text-gray-400 uppercase tracking-widest ml-1" htmlFor={`unavailable-reason-${index}`}>
                                                        {t("services.unavailability.reason")}
                                                    </label>
                                                    <input
                                                        id={`unavailable-reason-${index}`}
                                                        type="text"
                                                        maxLength={200}
                                                        placeholder={t("services.unavailability.reasonPlaceholder")}
                                                        className="w-full px-4 py-3 bg-white border border-gray-200 rounded-xl focus:ring-2 focus:ring-primary focus:border-transparent font-medium text-gray-700"
                                                        value={row.reason}
                                                        onChange={(e) => updatePeriod(index, { reason: e.target.value })}
                                                    />
                                                </div>
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() => removePeriod(index)}
                                                    aria-label={t("services.unavailability.remove")}
                                                    title={t("services.unavailability.remove")}
                                                >
                                                    <Trash2 className="w-4 h-4" />
                                                </Button>
                                            </li>
                                        ))}
                                    </ul>

                                    {formData.unavailablePeriods.length < MAX_UNAVAILABLE_PERIODS && (
                                        <Button type="button" variant="outline" size="sm" onClick={addPeriod} data-testid="add-unavailability">
                                            <Plus className="w-4 h-4" />
                                            {t("services.unavailability.add")}
                                        </Button>
                                    )}
                                </div>
                            </>
                        )}

                        {/* Extras offered on this service */}
                        {addons && (
                            <div className="md:col-span-2 space-y-4 pt-4">
                                <div>
                                    <h4 className="text-sm font-black text-gray-900 border-l-4 border-color-primary pl-3 flex items-center gap-2">
                                        <Layers className="w-4 h-4" /> {t("services.addons.title")}
                                    </h4>
                                    <p className="text-xs text-gray-500 mt-1 pl-4">{t("services.addons.subtitle")}</p>
                                </div>
                                <ServiceAddonPicker
                                    addons={addons}
                                    selectedIds={formData.addonIds}
                                    onChange={(ids) => setFormData({ ...formData, addonIds: ids })}
                                    showManageLink
                                />
                            </div>
                        )}
                    </div>
                </div>
            </Card>

            <div className="flex justify-end gap-4">
                <Button
                    type="button"
                    variant="outline"
                    onClick={onCancel}
                    className="px-8 py-6 rounded-2xl font-bold"
                >
                    {t("common.cancel")}
                </Button>
                <Button
                    type="submit"
                    variant="primary"
                    disabled={saving}
                    className="px-10 py-6 rounded-2xl font-black text-lg shadow-xl shadow-[color:var(--color-primary)]/20"
                >
                    {isEdit ? t("common.save") : t("services.addService")}
                    <CheckCircle className="ml-2 w-5 h-5" />
                </Button>
            </div>
        </form>
    );
}
