"use client";

import { useCallback, useEffect, useState } from "react";
import TeamLayout from "@/components/layout/TeamLayout";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import DayTimeline from "@/components/schedule/DayTimeline";
import WeekGrid from "@/components/schedule/WeekGrid";
import { Calendar, ChevronLeft, ChevronRight, Clock, Plus } from "lucide-react";
import { useTranslation } from "@/i18n";
import { useAuth } from "@/context/AuthProvider";
import { useWorkers } from "@/hooks/useServices";
import { scheduleService } from "@/lib/services";
import { addDays, toIsoDate, weekStartOf, type DaySchedule, type WeekSchedule } from "@/lib/domain/rules/scheduleRules";
import { BOOKING_STATUS_FILTER_OPTIONS, getBookingStatusColor } from "@/lib/constants/bookingStatus";
import type { SalonWorker } from "@/types";

const weekDays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const parseIso = (date: string): Date => {
    const [y, m, d] = date.split("-").map(Number);
    return new Date(y, m - 1, d);
};

export default function TeamSchedulesPage() {
    const { t, language } = useTranslation();
    const { activeSalonId } = useAuth();
    const salonId = activeSalonId ? Number(activeSalonId) : 0;
    const { workers } = useWorkers();

    const [selectedDate, setSelectedDate] = useState<string>(() => toIsoDate(new Date()));
    const [week, setWeek] = useState<(WeekSchedule & { workers: SalonWorker[] }) | null>(null);
    const [day, setDay] = useState<DaySchedule | null>(null);
    const [loadingWeek, setLoadingWeek] = useState(false);
    const [loadingDay, setLoadingDay] = useState(false);
    const [showDefaultHoursModal, setShowDefaultHoursModal] = useState(false);
    const [showTimeOffModal, setShowTimeOffModal] = useState(false);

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

    useEffect(() => { loadWeek(); }, [loadWeek]);
    useEffect(() => { loadDay(); }, [loadDay]);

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
                <Button variant="outline" size="sm" onClick={() => setShowDefaultHoursModal(true)}>
                    <Clock className="w-4 h-4" />
                    {t("team.defaultHours")}
                </Button>
                <Button variant="primary" size="sm" onClick={() => setShowTimeOffModal(true)}>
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

            {/* Default Hours Modal */}
            {showDefaultHoursModal && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
                    <Card className="max-w-2xl w-full max-h-[90vh] overflow-y-auto">
                        <div className="flex items-center justify-between mb-4 pb-4 border-b">
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 bg-gradient-to-br from-[var(--color-primary)] to-[var(--color-primary-dark)] rounded-lg flex items-center justify-center">
                                    <Clock className="w-5 h-5 text-white" />
                                </div>
                                <div>
                                    <h3 className="font-semibold text-gray-900">{t("team.defaultHours")}</h3>
                                    <p className="text-xs text-gray-500">{t("team.setDefaultWorkingHours")}</p>
                                </div>
                            </div>
                            <button
                                onClick={() => setShowDefaultHoursModal(false)}
                                className="text-gray-400 hover:text-gray-600"
                            >
                                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                </svg>
                            </button>
                        </div>
                        <div className="space-y-3">
                            {weekDays.map((day) => (
                                <div key={day} className="flex items-center gap-4 p-3 bg-gray-50 rounded-lg">
                                    <span className="w-20 font-medium text-gray-900">{t("common.days." + day)}</span>
                                    <div className="flex items-center gap-2 flex-1">
                                        <input
                                            type="time"
                                            defaultValue="09:00"
                                            className="px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-primary-light)]"
                                        />
                                        <span className="text-gray-500">-</span>
                                        <input
                                            type="time"
                                            defaultValue="18:00"
                                            className="px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-primary-light)]"
                                        />
                                        <label className="flex items-center gap-2">
                                            <input type="checkbox" className="w-4 h-4 rounded" defaultChecked={day !== "Sun"} />
                                            <span className="text-sm text-gray-600">{t("team.active")}</span>
                                        </label>
                                    </div>
                                </div>
                            ))}
                        </div>
                        <div className="flex justify-end gap-3 mt-6 pt-4 border-t">
                            <Button variant="outline" size="sm" onClick={() => setShowDefaultHoursModal(false)}>
                                {t("common.cancel")}
                            </Button>
                            <Button variant="primary" size="sm" onClick={() => {
                                // Here you would save the default hours
                                setShowDefaultHoursModal(false);
                            }}>
                                {t("common.save")}
                            </Button>
                        </div>
                    </Card>
                </div>
            )}

            {/* Add Time Off Modal */}
            {showTimeOffModal && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
                    <Card className="max-w-lg w-full">
                        <div className="flex items-center justify-between mb-4 pb-4 border-b">
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 bg-gradient-to-br from-[var(--color-secondary)] to-[var(--color-secondary-dark)] rounded-lg flex items-center justify-center">
                                    <Calendar className="w-5 h-5 text-white" />
                                </div>
                                <div>
                                    <h3 className="font-semibold text-gray-900">{t("team.addTimeOff")}</h3>
                                    <p className="text-xs text-gray-500">{t("team.requestTimeOff")}</p>
                                </div>
                            </div>
                            <button
                                onClick={() => setShowTimeOffModal(false)}
                                className="text-gray-400 hover:text-gray-600"
                            >
                                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                </svg>
                            </button>
                        </div>
                        <div className="space-y-4">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-2">{t("team.teamMember")}</label>
                                <select className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--color-primary-light)] text-sm">
                                    <option value="">{t("team.selectMember")}</option>
                                    {workers.map((member) => (
                                        <option key={member.id} value={member.id}>{member.name}</option>
                                    ))}
                                </select>
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-2">{t("team.startDate")}</label>
                                    <input
                                        type="date"
                                        className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--color-primary-light)] text-sm"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-2">{t("team.endDate")}</label>
                                    <input
                                        type="date"
                                        className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--color-primary-light)] text-sm"
                                    />
                                </div>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-2">{t("team.reason")}</label>
                                <textarea
                                    rows={3}
                                    className="w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--color-primary-light)] text-sm"
                                    placeholder={t("team.reasonPlaceholder")}
                                ></textarea>
                            </div>
                        </div>
                        <div className="flex justify-end gap-3 mt-6 pt-4 border-t">
                            <Button variant="outline" size="sm" onClick={() => setShowTimeOffModal(false)}>
                                {t("common.cancel")}
                            </Button>
                            <Button variant="primary" size="sm" onClick={() => {
                                // Here you would save the time off request
                                setShowTimeOffModal(false);
                            }}>
                                {t("common.save")}
                            </Button>
                        </div>
                    </Card>
                </div>
            )}
        </TeamLayout>
    );
}
