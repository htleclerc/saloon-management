"use client";

import { useTranslation } from "@/i18n";
import { toMinutes } from "@/lib/domain/rules/availabilityRules";
import { hourLabels, type DaySchedule } from "@/lib/domain/rules/scheduleRules";
import type { SalonWorker } from "@/types";
import ScheduleBlockCard from "./ScheduleBlockCard";

const HOUR_HEIGHT = 56; // px per hour

interface DayTimelineProps {
    schedule: DaySchedule;
    workers: SalonWorker[];
}

/** Hour-by-hour timeline of a day, one column per stylist, bookings placed to scale */
export default function DayTimeline({ schedule, workers }: DayTimelineProps) {
    const { t } = useTranslation();
    const labels = hourLabels(schedule.rangeStart, schedule.rangeEnd);
    const totalHeight = labels.length * HOUR_HEIGHT;
    const workerById = new Map(workers.map(w => [w.id, w]));
    const yOf = (minutes: number) => ((minutes - schedule.rangeStart) / 60) * HOUR_HEIGHT;

    if (schedule.workers.length === 0) {
        return <p className="text-sm text-gray-500 py-6 text-center">{t("team.schedule.noStylist")}</p>;
    }

    return (
        <div className="overflow-x-auto" data-testid="day-timeline">
            <div className="flex gap-2 min-w-[640px]">
                {/* Hour column */}
                <div className="w-14 shrink-0">
                    <div className="h-12" />
                    <div className="relative" style={{ height: totalHeight }}>
                        {labels.map((label, idx) => (
                            <div key={label} className="absolute left-0 right-0 text-xs text-gray-500 -translate-y-2" style={{ top: idx * HOUR_HEIGHT }}>
                                {label}
                            </div>
                        ))}
                    </div>
                </div>

                {schedule.workers.map(day => {
                    const worker = workerById.get(day.workerId);
                    const color = worker?.color || "var(--color-primary)";
                    const hoursStart = day.hours.active ? yOf(toMinutes(day.hours.start)) : 0;
                    const hoursEnd = day.hours.active ? yOf(toMinutes(day.hours.end)) : 0;
                    return (
                        <div key={day.workerId} className="flex-1 min-w-[150px]" data-testid="timeline-column">
                            <div className="h-12 flex flex-col items-center justify-center gap-0.5">
                                <span className="px-3 py-1 text-white text-xs rounded-full font-medium truncate max-w-full" style={{ backgroundColor: color }}>
                                    {worker?.name || `#${day.workerId}`}
                                </span>
                                <span className={`text-[10px] ${day.hours.timeOff ? "text-[var(--color-warning)] font-semibold" : "text-gray-500"}`}>
                                    {day.hours.active ? `${day.hours.start} - ${day.hours.end}` : day.hours.timeOff ? t("team.schedule.timeOff") : t("team.schedule.off")}
                                </span>
                            </div>
                            <div className="relative rounded-lg bg-gray-50 border border-gray-100" style={{ height: totalHeight }}>
                                {/* Hour lines */}
                                {labels.map((label, idx) => (
                                    <div key={label} className="absolute left-0 right-0 border-t border-gray-100" style={{ top: idx * HOUR_HEIGHT }} />
                                ))}
                                {/* Working hours */}
                                {day.hours.active && hoursEnd > hoursStart && (
                                    <div className="absolute left-0 right-0 bg-white" style={{ top: hoursStart, height: hoursEnd - hoursStart }} />
                                )}
                                {/* Bookings */}
                                {day.blocks.map(block => {
                                    const top = yOf(toMinutes(block.time));
                                    const height = Math.max(28, (block.duration / 60) * HOUR_HEIGHT - 2);
                                    const sharedNames = block.sharedWithIds.map(id => workerById.get(id)?.name || `#${id}`);
                                    return (
                                        <ScheduleBlockCard
                                            key={`${block.bookingId}-${day.workerId}`}
                                            block={block}
                                            sharedWithNames={sharedNames}
                                            compact={block.duration < 60}
                                            className="absolute left-1 right-1"
                                            style={{ top: top + 1, height }}
                                        />
                                    );
                                })}
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
