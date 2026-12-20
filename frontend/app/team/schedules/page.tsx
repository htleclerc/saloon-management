"use client";

import { useCallback, useEffect, useState } from "react";
import TeamLayout from "@/components/layout/TeamLayout";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import DayTimeline from "@/components/schedule/DayTimeline";
import WorkingHoursModal from "@/components/schedule/WorkingHoursModal";
import TimeOffForm, { type TimeOffFormValues } from "@/components/schedule/TimeOffForm";
import TimeOffList from "@/components/schedule/TimeOffList";
import WeekGrid from "@/components/schedule/WeekGrid";
import { Calendar, CalendarOff, ChevronLeft, ChevronRight, Clock, Plus } from "lucide-react";
import { useTranslation } from "@/i18n";
import { useAuth } from "@/context/AuthProvider";
import { useWorkers } from "@/hooks/useServices";
import { scheduleService, timeOffService, workerService, salonService, notificationService } from "@/lib/services";
import { useToast } from "@/context/ToastProvider";
import { useConfirm } from "@/context/ConfirmProvider";
import { addDays, toIsoDate, weekStartOf, type DaySchedule, type WeekSchedule } from "@/lib/domain/rules/scheduleRules";
import { BOOKING_STATUS_FILTER_OPTIONS, getBookingStatusColor } from "@/lib/constants/bookingStatus";
import type { OpeningHours, SalonWorker, WeeklySchedule, WorkerTimeOff } from "@/types";

const parseIso = (date: string): Date => {
    const [y, m, d] = date.split("-").map(Number);
    return new Date(y, m - 1, d);
};

export default function TeamSchedulesPage() {
    const { t, language } = useTranslation();
    const { activeSalonId } = useAuth();
    const salonId = activeSalonId ? Number(activeSalonId) : 0;
    const { workers, fetchWorkers } = useWorkers();
    const { showToast } = useToast();
    const { confirm } = useConfirm();

    const [selectedDate, setSelectedDate] = useState<string>(() => toIsoDate(new Date()));
    const [week, setWeek] = useState<(WeekSchedule & { workers: SalonWorker[] }) | null>(null);
    const [day, setDay] = useState<DaySchedule | null>(null);
    const [loadingWeek, setLoadingWeek] = useState(false);
    const [loadingDay, setLoadingDay] = useState(false);
    const [showHoursModal, setShowHoursModal] = useState(false);
    const [showTimeOffModal, setShowTimeOffModal] = useState(false);
    const [openingHours, setOpeningHours] = useState<OpeningHours[] | undefined>(undefined);
    const [timeOffs, setTimeOffs] = useState<WorkerTimeOff[]>([]);

    const weekStart = weekStartOf(selectedDate);

    const loadWeek = useCallback(async () => {
        if (!salonId) return;
        setLoadingWeek(true);
        try {
            setWeek(await scheduleService.getWeekSchedule(salonId, weekStart));
        } finally {
            setLoadingWeek(false);
        }
    }, [salonId, weekStart]);

    const loadDay = useCallback(async () => {
        if (!salonId) return;
        setLoadingDay(true);
        try {
            setDay(await scheduleService.getDaySchedule(salonId, selectedDate));
        } finally {
            setLoadingDay(false);
        }
    }, [salonId, selectedDate]);

    const loadTimeOffs = useCallback(async () => {
        if (!salonId) return;
        // Pending requests plus everything ending from this week on
        const [pending, upcoming] = await Promise.all([
            timeOffService.getPending(salonId),
            timeOffService.getAll(salonId, { from: weekStart }),
        ]);
        const seen = new Set<number>();
        setTimeOffs([...pending, ...upcoming].filter(e => (seen.has(e.id) ? false : (seen.add(e.id), true))));
    }, [salonId, weekStart]);

    useEffect(() => { loadWeek(); }, [loadWeek]);
    useEffect(() => { loadDay(); }, [loadDay]);
    useEffect(() => { loadTimeOffs(); }, [loadTimeOffs]);
    useEffect(() => {
        if (!salonId) return;
        salonService.getSettings(salonId).then(settings => setOpeningHours(settings?.openingHours)).catch(() => setOpeningHours(undefined));
    }, [salonId]);

    const teamWorkers = week?.workers ?? workers;
    const reloadPlanning = () => { loadWeek(); loadDay(); };

    const handleSaveHours = async (workerIds: number[], schedule: WeeklySchedule) => {
        for (const id of workerIds) await workerService.update(id, { weeklySchedule: schedule });
        showToast(t("common.success"), t("team.schedule.hoursSaved", { count: workerIds.length }), "success");
        fetchWorkers(salonId);
        reloadPlanning();
    };

    const handleAddTimeOff = async (values: TimeOffFormValues) => {
        await timeOffService.create({ salonId, workerId: values.workerId, startDate: values.startDate, endDate: values.endDate, reason: values.reason || undefined });
        showToast(t("common.success"), t("team.schedule.timeOffSaved"), "success");
        loadTimeOffs();
        reloadPlanning();
    };

    const notifyWorker = async (entry: WorkerTimeOff, status: 'approved' | 'rejected') => {
        const userCode = await workerService.getUserCode(entry.workerId);
        if (!userCode) return;
        await notificationService.create({
            userCode,
            type: status === 'approved' ? 'success' : 'warning',
            title: t(`team.schedule.notifyTimeOff.${status}Title`),
            message: t(`team.schedule.notifyTimeOff.${status}Message`, { start: entry.startDate, end: entry.endDate }),
        });
    };

    const handleDecide = async (entry: WorkerTimeOff, status: 'approved' | 'rejected') => {
        try {
            await timeOffService.decide(entry.id, { status }, ({ entry: updated }) => notifyWorker(updated, status));
            showToast(t("common.success"), t(`team.schedule.timeOffStatus.${status}`), "success");
            loadTimeOffs();
            reloadPlanning();
        } catch (err) {
            showToast(t("common.error"), err instanceof Error ? err.message : t("common.error"), "error");
        }
    };

    const handleRemoveTimeOff = async (entry: WorkerTimeOff) => {
        const ok = await confirm({ title: t("team.schedule.removeTimeOff"), message: t("team.schedule.removeTimeOffConfirm"), type: "warning", confirmText: t("common.delete"), cancelText: t("common.cancel") });
        if (!ok) return;
        await timeOffService.remove(entry.id);
        loadTimeOffs();
        reloadPlanning();
    };

    const pendingCount = timeOffs.filter(e => e.status === 'pending').length;

    const formatLongDate = (iso: string) => parseIso(iso).toLocaleDateString(language, { weekday: "long", year: "numeric", month: "long", day: "numeric" });
    const weekRange = `${parseIso(weekStart).toLocaleDateString(language, { month: "long", day: "numeric" })} – ${parseIso(addDays(weekStart, 6)).toLocaleDateString(language, { month: "long", day: "numeric", year: "numeric" })}`;
    const today = toIsoDate(new Date());

    return (
        <TeamLayout
            title={t("team.schedules")}
            description={t("team.schedulesDesc")}
        >
            {/* Quick Actions */}
            <div className="flex justify-end gap-3">
                <Button variant="outline" size="sm" onClick={() => setShowHoursModal(true)} data-testid="open-hours">
                    <Clock className="w-4 h-4" />
                    {t("team.schedule.workingHours")}
                </Button>
                <Button variant="primary" size="sm" onClick={() => setShowTimeOffModal(true)} data-testid="open-time-off">
                    <Plus className="w-4 h-4" />
                    {t("team.addTimeOff")}
                </Button>
            </div>

            {/* Weekly Schedule Grid */}
            <Card>
                <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-gradient-to-br from-[var(--color-primary)] to-[var(--color-primary-dark)] rounded-lg flex items-center justify-center">
                            <Calendar className="w-5 h-5 text-white" />
                        </div>
                        <div>
                            <h3 className="font-semibold text-gray-900">{t("team.weeklySchedule")}</h3>
                            <p className="text-xs text-gray-500" data-testid="week-range">{t("team.weekOf")} {weekRange}</p>
                        </div>
                    </div>
                    <div className="flex gap-2 items-center">
                        <Button variant="outline" size="sm" onClick={() => setSelectedDate(addDays(weekStart, -7))} aria-label={t("team.schedule.prevWeek")} data-testid="prev-week">
                            <ChevronLeft className="w-4 h-4" />
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => setSelectedDate(today)}>{t("team.schedule.thisWeek")}</Button>
                        <Button variant="outline" size="sm" onClick={() => setSelectedDate(addDays(weekStart, 7))} aria-label={t("team.schedule.nextWeek")} data-testid="next-week">
                            <ChevronRight className="w-4 h-4" />
                        </Button>
                    </div>
                </div>

                {week ? (
                    <div className={loadingWeek ? "opacity-60 transition-opacity" : ""}>
                        <WeekGrid schedule={week} workers={week.workers} selectedDate={selectedDate} onSelectDate={setSelectedDate} workerHref={w => `/team/detail/${w.id}`} />
                    </div>
                ) : (
                    <p className="text-sm text-gray-500 py-6 text-center">{t("common.loading")}</p>
                )}
            </Card>

            {/* Day Timeline */}
            <Card>
                <div className="flex items-center justify-between mb-4 flex-wrap gap-4">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-gradient-to-br from-[var(--color-secondary)] to-[var(--color-secondary-dark)] rounded-lg flex items-center justify-center">
                            <Clock className="w-5 h-5 text-white" />
                        </div>
                        <div>
                            <h3 className="font-semibold text-gray-900">{selectedDate === today ? t("team.today") : t("team.schedule.dayTimeline")}</h3>
                            <p className="text-xs text-gray-500" data-testid="selected-date">{formatLongDate(selectedDate)}</p>
                        </div>
                    </div>
                    <div className="flex gap-2 items-center flex-wrap">
                        <input
                            type="date"
                            value={selectedDate}
                            onChange={(e) => { if (e.target.value) setSelectedDate(e.target.value); }}
                            className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-primary-light)]"
                        />
                        <div className="flex gap-2">
                            <Button variant="outline" size="sm" onClick={() => setSelectedDate(addDays(selectedDate, -1))}>{t("team.yesterday")}</Button>
                            <Button variant="primary" size="sm" onClick={() => setSelectedDate(today)}>{t("team.today")}</Button>
                            <Button variant="outline" size="sm" onClick={() => setSelectedDate(addDays(selectedDate, 1))}>{t("team.tomorrow")}</Button>
                        </div>
                    </div>
                </div>

                {day ? (
                    <div className={loadingDay ? "opacity-60 transition-opacity" : ""}>
                        <DayTimeline schedule={day} workers={workers.length > 0 ? workers : (week?.workers ?? [])} />
                    </div>
                ) : (
                    <p className="text-sm text-gray-500 py-6 text-center">{t("common.loading")}</p>
                )}

                {/* Legend */}
                <div className="flex flex-wrap gap-2 mt-4 pt-3 border-t border-gray-100">
                    <span className="text-xs text-gray-500 mr-1">{t("team.schedule.legend")}:</span>
                    {BOOKING_STATUS_FILTER_OPTIONS.map(option => (
                        <span key={option.code} className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${getBookingStatusColor(option.code)}`}>{t(option.labelKey)}</span>
                    ))}
                </div>
            </Card>

            {/* Time off */}
            <Card>
                <div className="flex items-center justify-between mb-2 flex-wrap gap-3">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-gradient-to-br from-[var(--color-warning)] to-[var(--color-warning)] opacity-90 rounded-lg flex items-center justify-center">
                            <CalendarOff className="w-5 h-5 text-white" />
                        </div>
                        <div>
                            <h3 className="font-semibold text-gray-900">{t("team.schedule.timeOffTitle")}</h3>
                            <p className="text-xs text-gray-500">
                                {pendingCount > 0 ? t("team.schedule.pendingRequests", { count: pendingCount }) : t("team.schedule.timeOffHint")}
                            </p>
                        </div>
                    </div>
                </div>
                <TimeOffList entries={timeOffs} workers={teamWorkers} onDecide={handleDecide} onRemove={handleRemoveTimeOff} emptyLabel={t("team.schedule.noTimeOff")} />
            </Card>

            {showHoursModal && (
                <WorkingHoursModal
                    workers={teamWorkers}
                    openingHours={openingHours}
                    onClose={() => setShowHoursModal(false)}
                    onSave={handleSaveHours}
                />
            )}

            {showTimeOffModal && (
                <TimeOffForm
                    workers={teamWorkers}
                    defaultDate={selectedDate}
                    title={t("team.addTimeOff")}
                    hint={t("team.requestTimeOff")}
                    submitLabel={t("common.save")}
                    onClose={() => setShowTimeOffModal(false)}
                    onSubmit={handleAddTimeOff}
                />
            )}
        </TeamLayout>
    );
}
