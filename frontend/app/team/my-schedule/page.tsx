"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarDays, CalendarOff, ChevronLeft, ChevronRight, Clock, Scissors, UserX } from "lucide-react";
import MainLayout from "@/components/layout/MainLayout";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import StatCard from "@/components/ui/StatCard";
import ScheduleBlockCard from "@/components/schedule/ScheduleBlockCard";
import TimeOffForm, { type TimeOffFormValues } from "@/components/schedule/TimeOffForm";
import TimeOffList from "@/components/schedule/TimeOffList";
import { useToast } from "@/context/ToastProvider";
import { useTranslation } from "@/i18n";
import { useAuth } from "@/context/AuthProvider";
import { scheduleService, workerService, timeOffService } from "@/lib/services";
import type { WorkerWeekSchedule } from "@/lib/services/ScheduleService";
import { addDays, toIsoDate, weekDayKeyOf, weekStartOf } from "@/lib/domain/rules/scheduleRules";
import type { SalonWorker, WorkerTimeOff } from "@/types";

const parseIso = (date: string): Date => {
    const [y, m, d] = date.split("-").map(Number);
    return new Date(y, m - 1, d);
};

const formatHours = (minutes: number): string => {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m === 0 ? `${h}h` : `${h}h${m.toString().padStart(2, "0")}`;
};

/** A stylist's own week: working hours and the appointments they are on */
export default function MySchedulePage() {
    const { t, language } = useTranslation();
    const { user, activeSalonId } = useAuth();
    const salonId = activeSalonId ? Number(activeSalonId) : 0;

    const [worker, setWorker] = useState<SalonWorker | null | undefined>(undefined);
    const [colleagues, setColleagues] = useState<SalonWorker[]>([]);
    const [selectedDate, setSelectedDate] = useState<string>(() => toIsoDate(new Date()));
    const [week, setWeek] = useState<WorkerWeekSchedule | null>(null);
    const [loading, setLoading] = useState(false);
    const [timeOffs, setTimeOffs] = useState<WorkerTimeOff[]>([]);
    const [showRequest, setShowRequest] = useState(false);
    const { showToast } = useToast();

    const weekStart = weekStartOf(selectedDate);
    const today = toIsoDate(new Date());

    // Resolve the stylist record of the logged-in user
    useEffect(() => {
        if (!salonId || !user) return;
        let cancelled = false;
        (async () => {
            const [found, all] = await Promise.all([
                scheduleService.findWorkerForUser(salonId, {
                    id: user.id ? Number(user.id) : undefined,
                    email: user.email,
                    workerId: user.workerId ? Number(user.workerId) : undefined,
                }),
                workerService.getAll(salonId),
            ]);
            if (!cancelled) {
                setWorker(found);
                setColleagues(all);
            }
        })();
        return () => { cancelled = true; };
    }, [salonId, user]);

    const loadWeek = useCallback(async () => {
        if (!salonId || !worker) return;
        setLoading(true);
        try {
            setWeek(await scheduleService.getWorkerWeekSchedule(salonId, worker.id, weekStart));
        } finally {
            setLoading(false);
        }
    }, [salonId, worker, weekStart]);

    useEffect(() => { loadWeek(); }, [loadWeek]);

    const loadTimeOffs = useCallback(async () => {
        if (!salonId || !worker) return;
        setTimeOffs(await timeOffService.getAll(salonId, { workerId: worker.id, from: today }));
    }, [salonId, worker, today]);
    useEffect(() => { loadTimeOffs(); }, [loadTimeOffs]);

    const handleRequest = async (values: TimeOffFormValues) => {
        await timeOffService.create({ salonId, workerId: values.workerId, startDate: values.startDate, endDate: values.endDate, reason: values.reason || undefined }, { asRequest: true });
        showToast(t("common.success"), t("team.schedule.requestSent"), "success");
        loadTimeOffs();
    };

    const nameOf = (id: number) => colleagues.find(w => w.id === id)?.name || `#${id}`;
    const weekRange = `${parseIso(weekStart).toLocaleDateString(language, { month: "long", day: "numeric" })} – ${parseIso(addDays(weekStart, 6)).toLocaleDateString(language, { month: "long", day: "numeric", year: "numeric" })}`;
    const workingDays = week ? week.days.filter(d => d.hours.active).length : 0;

    return (
        <MainLayout>
            <div className="space-y-6" data-testid="my-schedule-page">
                <div className="flex items-center justify-between flex-wrap gap-3">
                    <div>
                        <h1 className="text-2xl md:text-3xl font-bold text-gray-900">{t("team.schedule.mySchedule")}</h1>
                        <p className="text-gray-500 text-sm md:text-base mt-1">{t("team.schedule.myScheduleDesc")}</p>
                    </div>
                    <div className="flex gap-2 items-center flex-wrap">
                        {worker && (
                            <Button variant="primary" size="sm" onClick={() => setShowRequest(true)} data-testid="open-request">
                                <CalendarOff className="w-4 h-4" />
                                {t("team.schedule.requestTimeOff")}
                            </Button>
                        )}
                        <Button variant="outline" size="sm" onClick={() => setSelectedDate(addDays(weekStart, -7))} aria-label={t("team.schedule.prevWeek")} data-testid="prev-week">
                            <ChevronLeft className="w-4 h-4" />
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => setSelectedDate(today)}>{t("team.schedule.thisWeek")}</Button>
                        <Button variant="outline" size="sm" onClick={() => setSelectedDate(addDays(weekStart, 7))} aria-label={t("team.schedule.nextWeek")} data-testid="next-week">
                            <ChevronRight className="w-4 h-4" />
                        </Button>
                    </div>
                </div>

                {worker === null && (
                    <Card>
                        <div className="flex items-start gap-3 text-gray-600" data-testid="no-worker-record">
                            <UserX className="w-6 h-6 text-[var(--color-warning)] shrink-0" />
                            <div>
                                <p className="font-semibold text-gray-900">{t("team.schedule.noWorkerRecordTitle")}</p>
                                <p className="text-sm">{t("team.schedule.noWorkerRecord")}</p>
                            </div>
                        </div>
                    </Card>
                )}

                {worker && (
                    <>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                            <StatCard title={t("team.schedule.weekBookings")} value={String(week?.totalBookings ?? 0)} icon={Scissors} gradient="bg-gradient-to-br from-[var(--color-primary)] to-[var(--color-primary-dark)]" />
                            <StatCard title={t("team.schedule.weekBookedHours")} value={formatHours(week?.totalBookedMinutes ?? 0)} icon={Clock} gradient="bg-gradient-to-br from-[var(--color-secondary)] to-[var(--color-secondary-dark)]" />
                            <StatCard title={t("team.schedule.workingDays")} value={String(workingDays)} icon={CalendarDays} gradient="bg-gradient-to-br from-[var(--color-success)] to-[var(--color-success-dark)]" />
                        </div>

                        <Card>
                            <div className="flex items-center gap-3 mb-4">
                                <div className="w-10 h-10 rounded-full flex items-center justify-center text-white font-semibold" style={{ backgroundColor: worker.color || "var(--color-primary)" }}>
                                    {worker.name[0]}
                                </div>
                                <div>
                                    <h3 className="font-semibold text-gray-900">{worker.name}</h3>
                                    <p className="text-xs text-gray-500" data-testid="week-range">{t("team.weekOf")} {weekRange}</p>
                                </div>
                            </div>

                            {!week ? (
                                <p className="text-sm text-gray-500 py-6 text-center">{t("common.loading")}</p>
                            ) : (
                                <div className={`grid grid-cols-1 md:grid-cols-2 xl:grid-cols-7 gap-3 ${loading ? "opacity-60" : ""}`}>
                                    {week.days.map(day => {
                                        const isToday = day.date === today;
                                        return (
                                            <div key={day.date} data-testid="my-day" className={`rounded-xl border p-3 flex flex-col gap-2 ${isToday ? "border-[var(--color-primary)] bg-[var(--color-primary-light)]/30" : "border-gray-100 bg-gray-50"}`}>
                                                <div className="flex items-center justify-between">
                                                    <div>
                                                        <div className="text-sm font-semibold text-gray-900">{t("common.days." + weekDayKeyOf(day.date))} {day.date.slice(8, 10)}/{day.date.slice(5, 7)}</div>
                                                        <div className={`text-[11px] ${day.hours.timeOff ? "text-[var(--color-warning)] font-semibold" : "text-gray-500"}`}>
                                                            {day.hours.active ? `${day.hours.start} - ${day.hours.end}` : day.hours.timeOff ? t("team.schedule.timeOff") : t("team.schedule.off")}
                                                        </div>
                                                    </div>
                                                    {day.blocks.length > 0 && (
                                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap bg-white text-[var(--color-primary)] border border-[var(--color-primary-light)]">
                                                            {t("team.schedule.bookingsCount", { count: day.blocks.length })}
                                                        </span>
                                                    )}
                                                </div>
                                                {day.blocks.length === 0 ? (
                                                    <p className="text-xs text-gray-400 py-2">{day.hours.active ? t("team.schedule.noBookings") : ""}</p>
                                                ) : (
                                                    <div className="flex flex-col gap-1.5">
                                                        {day.blocks.map(block => (
                                                            <ScheduleBlockCard key={block.bookingId} block={block} sharedWithNames={block.sharedWithIds.map(nameOf)} />
                                                        ))}
                                                    </div>
                                                )}
                                                {day.hours.active && (
                                                    <div className="text-[10px] text-gray-500 mt-auto">{formatHours(day.bookedMinutes)} · {t("team.schedule.freeHours", { hours: formatHours(day.freeMinutes) })}</div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </Card>

                        <Card>
                            <div className="flex items-center gap-3 mb-2">
                                <div className="w-10 h-10 bg-gradient-to-br from-[var(--color-warning)] to-[var(--color-warning)] opacity-90 rounded-lg flex items-center justify-center">
                                    <CalendarOff className="w-5 h-5 text-white" />
                                </div>
                                <div>
                                    <h3 className="font-semibold text-gray-900">{t("team.schedule.myTimeOff")}</h3>
                                    <p className="text-xs text-gray-500">{t("team.schedule.myTimeOffHint")}</p>
                                </div>
                            </div>
                            <TimeOffList entries={timeOffs} emptyLabel={t("team.schedule.noTimeOff")} />
                        </Card>

                        {showRequest && (
                            <TimeOffForm
                                workers={[worker]}
                                defaultDate={today}
                                title={t("team.schedule.requestTimeOff")}
                                hint={t("team.schedule.requestTimeOffHint")}
                                submitLabel={t("team.schedule.sendRequest")}
                                onClose={() => setShowRequest(false)}
                                onSubmit={handleRequest}
                            />
                        )}
                    </>
                )}
            </div>
        </MainLayout>
    );
}
