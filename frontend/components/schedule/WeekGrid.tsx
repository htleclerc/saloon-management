"use client";

import Link from "next/link";
import { useTranslation } from "@/i18n";
import { weekDayKeyOf, type WeekSchedule, type WorkerDaySchedule } from "@/lib/domain/rules/scheduleRules";
import type { SalonWorker } from "@/types";

interface WeekGridProps {
    schedule: WeekSchedule;
    workers: SalonWorker[];
    /** Highlighted column (ISO date), e.g. today or the selected day */
    selectedDate?: string;
    onSelectDate?: (date: string) => void;
    /** Stylist detail link, e.g. for the manager view */
    workerHref?: (worker: SalonWorker) => string;
}

const formatHours = (minutes: number): string => {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m === 0 ? `${h}h` : `${h}h${m.toString().padStart(2, "0")}`;
};

function DayCell({ day, t }: { day: WorkerDaySchedule; t: (key: string, params?: Record<string, string | number>) => string }) {
    if (day.hours.timeOff) {
        return (
            <div className="flex flex-col items-center gap-1" title={day.hours.timeOff.reason || ''}>
                <span className="px-2 py-1 bg-[var(--color-warning-light)] text-[var(--color-warning)] text-xs rounded-full font-medium" data-testid="cell-time-off">{t("team.schedule.timeOff")}</span>
                {day.blocks.length > 0 && <span className="text-[10px] text-[var(--color-error)] font-semibold">{t("team.schedule.bookingsCount", { count: day.blocks.length })}</span>}
            </div>
        );
    }
    if (!day.hours.active && day.blocks.length === 0) {
        return <span className="px-2 py-1 bg-gray-100 text-gray-500 text-xs rounded-full">{t("team.schedule.off")}</span>;
    }
    const pct = Math.round(day.load * 100);
    const tone = pct >= 85 ? "bg-[var(--color-error)]" : pct >= 50 ? "bg-[var(--color-warning)]" : "bg-[var(--color-success)]";
    return (
        <div className="flex flex-col items-center gap-1">
            <span className={`px-2 py-0.5 text-xs rounded-full font-medium ${day.blocks.length > 0 ? "bg-[var(--color-primary-light)] text-[var(--color-primary)]" : "bg-gray-50 text-gray-500"}`}>
                {t("team.schedule.bookingsCount", { count: day.blocks.length })}
            </span>
            <span className="text-[10px] text-gray-500">{formatHours(day.bookedMinutes)} · {t("team.schedule.freeHours", { hours: formatHours(day.freeMinutes) })}</span>
            <div className="w-16 h-1.5 bg-gray-100 rounded-full overflow-hidden" title={`${pct}%`}>
                <div className={`h-full ${tone}`} style={{ width: `${pct}%` }} />
            </div>
        </div>
    );
}

/** Stylists x days grid with the number of bookings, booked / free hours and the load of each day */
export default function WeekGrid({ schedule, workers, selectedDate, onSelectDate, workerHref }: WeekGridProps) {
    const { t } = useTranslation();
    return (
        <div className="overflow-x-auto" data-testid="week-grid">
            <table className="w-full min-w-[760px]">
                <thead>
                    <tr className="border-b border-gray-100">
                        <th className="py-3 px-2 text-left text-sm font-semibold text-gray-600 w-40">{t("team.team")}</th>
                        {schedule.days.map(date => {
                            const selected = date === selectedDate;
                            return (
                                <th key={date} className="py-2 px-1 text-center">
                                    <button
                                        type="button"
                                        onClick={() => onSelectDate?.(date)}
                                        className={`w-full rounded-lg px-2 py-1 text-sm font-semibold transition-colors ${selected ? "bg-[var(--color-primary)] text-white" : "text-gray-600 hover:bg-gray-50"}`}
                                    >
                                        <div>{t("common.days." + weekDayKeyOf(date))}</div>
                                        <div className={`text-[10px] font-normal ${selected ? "text-white/80" : "text-gray-400"}`}>{date.slice(8, 10)}/{date.slice(5, 7)}</div>
                                    </button>
                                </th>
                            );
                        })}
                    </tr>
                </thead>
                <tbody>
                    {workers.length === 0 && (
                        <tr><td colSpan={8} className="py-6 text-center text-sm text-gray-500">{t("team.schedule.noStylist")}</td></tr>
                    )}
                    {workers.map(worker => (
                        <tr key={worker.id} className="border-b border-gray-50 hover:bg-gray-50" data-testid="week-row">
                            <td className="py-3 px-2">
                                <div className="flex items-center gap-2">
                                    <div className="w-8 h-8 rounded-full flex items-center justify-center text-white font-semibold text-xs shrink-0" style={{ backgroundColor: worker.color || "var(--color-primary)" }}>
                                        {worker.name[0]}
                                    </div>
                                    {workerHref ? (
                                        <Link href={workerHref(worker)} className="font-medium text-gray-900 text-sm hover:text-[var(--color-primary)]">{worker.name}</Link>
                                    ) : (
                                        <span className="font-medium text-gray-900 text-sm">{worker.name}</span>
                                    )}
                                </div>
                            </td>
                            {schedule.days.map(date => {
                                const day = schedule.byWorker[worker.id]?.[date];
                                return (
                                    <td key={date} className={`py-3 px-1 text-center ${date === selectedDate ? "bg-[var(--color-primary-light)]/40" : ""}`}>
                                        {day ? <DayCell day={day} t={t} /> : null}
                                    </td>
                                );
                            })}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
