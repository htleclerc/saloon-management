"use client";

import { useState } from "react";
import { Calendar, X } from "lucide-react";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import { useTranslation } from "@/i18n";
import type { SalonWorker } from "@/types";

export interface TimeOffFormValues {
    workerId: number;
    startDate: string;
    endDate: string;
    reason: string;
}

interface TimeOffFormProps {
    /** Stylists to choose from; a single stylist hides the selector (own request) */
    workers: SalonWorker[];
    defaultDate?: string;
    title: string;
    hint: string;
    submitLabel: string;
    onClose: () => void;
    onSubmit: (values: TimeOffFormValues) => Promise<void>;
}

/** Modal to record (manager) or request (stylist) days off */
export default function TimeOffForm({ workers, defaultDate, title, hint, submitLabel, onClose, onSubmit }: TimeOffFormProps) {
    const { t } = useTranslation();
    const [workerId, setWorkerId] = useState<number>(workers[0]?.id ?? 0);
    const [startDate, setStartDate] = useState(defaultDate || "");
    const [endDate, setEndDate] = useState(defaultDate || "");
    const [reason, setReason] = useState("");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleSubmit = async () => {
        setError(null);
        if (!workerId) { setError(t("team.selectMember")); return; }
        if (!startDate || !endDate) { setError(t("team.schedule.timeOffDatesRequired")); return; }
        if (endDate < startDate) { setError(t("team.schedule.timeOffDatesOrder")); return; }
        setSaving(true);
        try {
            await onSubmit({ workerId, startDate, endDate, reason: reason.trim() });
            onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : t("common.error"));
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" data-testid="time-off-form">
            <Card className="max-w-lg w-full">
                <div className="flex items-center justify-between mb-4 pb-4 border-b">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-gradient-to-br from-[var(--color-secondary)] to-[var(--color-secondary-dark)] rounded-lg flex items-center justify-center">
                            <Calendar className="w-5 h-5 text-white" />
                        </div>
                        <div>
                            <h3 className="font-semibold text-gray-900">{title}</h3>
                            <p className="text-xs text-gray-500">{hint}</p>
                        </div>
                    </div>
                    <button onClick={onClose} className="text-gray-400 hover:text-gray-600" aria-label={t("common.close")}>
                        <X className="w-6 h-6" />
                    </button>
                </div>
                <div className="space-y-4">
                    {workers.length > 1 && (
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">{t("team.teamMember")}</label>
                            <select
                                value={workerId}
                                onChange={e => setWorkerId(Number(e.target.value))}
                                data-testid="time-off-worker"
                                className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--color-primary-light)] text-sm"
                            >
                                {workers.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
                            </select>
                        </div>
                    )}
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">{t("team.startDate")}</label>
                            <input type="date" value={startDate} onChange={e => { setStartDate(e.target.value); if (!endDate || endDate < e.target.value) setEndDate(e.target.value); }} data-testid="time-off-start"
                                className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--color-primary-light)] text-sm" />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">{t("team.endDate")}</label>
                            <input type="date" value={endDate} min={startDate || undefined} onChange={e => setEndDate(e.target.value)} data-testid="time-off-end"
                                className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--color-primary-light)] text-sm" />
                        </div>
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">{t("team.reason")}</label>
                        <textarea rows={3} value={reason} onChange={e => setReason(e.target.value)} placeholder={t("team.reasonPlaceholder")} data-testid="time-off-reason"
                            className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--color-primary-light)] text-sm" />
                    </div>
                    {error && <p className="text-sm text-[var(--color-error)]" data-testid="time-off-error">{error}</p>}
                </div>
                <div className="flex justify-end gap-3 mt-6 pt-4 border-t">
                    <Button variant="outline" size="sm" onClick={onClose}>{t("common.cancel")}</Button>
                    <Button variant="primary" size="sm" onClick={handleSubmit} disabled={saving} data-testid="time-off-submit">{submitLabel}</Button>
                </div>
            </Card>
        </div>
    );
}
