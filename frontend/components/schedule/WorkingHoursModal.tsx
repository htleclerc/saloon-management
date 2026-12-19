"use client";

import { useEffect, useState } from "react";
import { Clock, X } from "lucide-react";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import { useTranslation } from "@/i18n";
import { WEEK_DAY_KEYS, workerHoursOn, type WeekDayKey } from "@/lib/domain/rules/scheduleRules";
import type { OpeningHours, SalonWorker, ScheduleDay, WeeklySchedule } from "@/types";

interface WorkingHoursModalProps {
    workers: SalonWorker[];
    openingHours?: OpeningHours[];
    initialWorkerId?: number;
    onClose: () => void;
    /** Persist the schedule for the given stylists; the modal shows errors thrown here */
    onSave: (workerIds: number[], schedule: WeeklySchedule) => Promise<void>;
}

// Any Monday: used only to resolve the fallback hours of each weekday
const REFERENCE_WEEK: Record<WeekDayKey, string> = { Mon: '2026-01-05', Tue: '2026-01-06', Wed: '2026-01-07', Thu: '2026-01-08', Fri: '2026-01-09', Sat: '2026-01-10', Sun: '2026-01-11' };

const scheduleOf = (worker: SalonWorker | undefined, openingHours?: OpeningHours[]): WeeklySchedule => {
    const result: WeeklySchedule = {};
    for (const key of WEEK_DAY_KEYS) {
        const fallback = worker ? workerHoursOn(worker, REFERENCE_WEEK[key], openingHours) : { active: key !== 'Sun', start: '09:00', end: '18:00' };
        result[key] = { active: fallback.active, start: fallback.start, end: fallback.end };
    }
    return result;
};

/** Edit the weekly working hours of one stylist, or of the whole team at once */
export default function WorkingHoursModal({ workers, openingHours, initialWorkerId, onClose, onSave }: WorkingHoursModalProps) {
    const { t } = useTranslation();
    const [workerId, setWorkerId] = useState<number>(initialWorkerId ?? workers[0]?.id ?? 0);
    const [applyToAll, setApplyToAll] = useState(false);
    const [schedule, setSchedule] = useState<WeeklySchedule>(() => scheduleOf(workers.find(w => w.id === (initialWorkerId ?? workers[0]?.id)), openingHours));
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        setSchedule(scheduleOf(workers.find(w => w.id === workerId), openingHours));
    }, [workerId, workers, openingHours]);

    const updateDay = (key: WeekDayKey, patch: Partial<ScheduleDay>) =>
        setSchedule(prev => ({ ...prev, [key]: { ...prev[key], ...patch } }));

    const handleSave = async () => {
        setError(null);
        for (const key of WEEK_DAY_KEYS) {
            const day = schedule[key];
            if (day.active && day.end <= day.start) {
                setError(t("team.schedule.hoursInvalid", { day: t("common.days." + key) }));
                return;
            }
        }
        setSaving(true);
        try {
            await onSave(applyToAll ? workers.map(w => w.id) : [workerId], schedule);
            onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : t("common.error"));
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" data-testid="working-hours-modal">
            <Card className="max-w-2xl w-full max-h-[90vh] overflow-y-auto">
                <div className="flex items-center justify-between mb-4 pb-4 border-b">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-gradient-to-br from-[var(--color-primary)] to-[var(--color-primary-dark)] rounded-lg flex items-center justify-center">
                            <Clock className="w-5 h-5 text-white" />
                        </div>
                        <div>
                            <h3 className="font-semibold text-gray-900">{t("team.schedule.workingHours")}</h3>
                            <p className="text-xs text-gray-500">{t("team.schedule.workingHoursHint")}</p>
                        </div>
                    </div>
                    <button onClick={onClose} className="text-gray-400 hover:text-gray-600" aria-label={t("common.close")}>
                        <X className="w-6 h-6" />
                    </button>
                </div>

                <div className="flex flex-wrap items-end gap-4 mb-4">
                    <div className="flex-1 min-w-[200px]">
                        <label className="block text-sm font-medium text-gray-700 mb-2">{t("team.teamMember")}</label>
                        <select
                            value={workerId}
                            onChange={e => setWorkerId(Number(e.target.value))}
                            data-testid="hours-worker"
                            className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--color-primary-light)] text-sm"
                        >
                            {workers.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
                        </select>
                    </div>
                    <label className="flex items-center gap-2 pb-3 text-sm text-gray-700">
                        <input type="checkbox" className="w-4 h-4 rounded" checked={applyToAll} onChange={e => setApplyToAll(e.target.checked)} data-testid="hours-apply-all" />
                        {t("team.schedule.applyToAll")}
                    </label>
                </div>

                <div className="space-y-3">
                    {WEEK_DAY_KEYS.map(key => {
                        const day = schedule[key];
                        return (
                            <div key={key} className="flex items-center gap-4 p-3 bg-gray-50 rounded-lg" data-testid={`hours-row-${key}`}>
                                <span className="w-20 font-medium text-gray-900">{t("common.days." + key)}</span>
                                <div className="flex items-center gap-2 flex-1 flex-wrap">
                                    <input
                                        type="time"
                                        value={day.start}
                                        disabled={!day.active}
                                        onChange={e => updateDay(key, { start: e.target.value })}
                                        className="px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-primary-light)] disabled:opacity-50"
                                    />
                                    <span className="text-gray-500">-</span>
                                    <input
                                        type="time"
                                        value={day.end}
                                        disabled={!day.active}
                                        onChange={e => updateDay(key, { end: e.target.value })}
                                        className="px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-primary-light)] disabled:opacity-50"
                                    />
                                    <label className="flex items-center gap-2">
                                        <input type="checkbox" className="w-4 h-4 rounded" checked={day.active} onChange={e => updateDay(key, { active: e.target.checked })} data-testid={`hours-active-${key}`} />
                                        <span className="text-sm text-gray-600">{t("team.active")}</span>
                                    </label>
                                </div>
                            </div>
                        );
                    })}
                </div>

                {error && <p className="mt-3 text-sm text-[var(--color-error)]" data-testid="hours-error">{error}</p>}

                <div className="flex justify-end gap-3 mt-6 pt-4 border-t">
                    <Button variant="outline" size="sm" onClick={onClose}>{t("common.cancel")}</Button>
                    <Button variant="primary" size="sm" onClick={handleSave} disabled={saving || workers.length === 0} data-testid="hours-save">{t("common.save")}</Button>
                </div>
            </Card>
        </div>
    );
}
