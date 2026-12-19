"use client";

import { Check, Trash2, X } from "lucide-react";
import { useTranslation } from "@/i18n";
import { timeOffDays } from "@/lib/domain/rules/timeOffRules";
import type { SalonWorker, WorkerTimeOff } from "@/types";

const STATUS_STYLES: Record<WorkerTimeOff['status'], string> = {
    pending: "bg-[var(--color-warning-light)] text-[var(--color-warning)]",
    approved: "bg-[var(--color-success-light)] text-[var(--color-success)]",
    rejected: "bg-gray-100 text-gray-500",
};

interface TimeOffListProps {
    entries: WorkerTimeOff[];
    workers?: SalonWorker[];
    /** Manager actions; omitted on the stylist view */
    onDecide?: (entry: WorkerTimeOff, status: 'approved' | 'rejected') => void;
    onRemove?: (entry: WorkerTimeOff) => void;
    emptyLabel: string;
}

const fmt = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/** Time off entries with their status and, for managers, approve / reject / delete */
export default function TimeOffList({ entries, workers, onDecide, onRemove, emptyLabel }: TimeOffListProps) {
    const { t } = useTranslation();
    if (entries.length === 0) return <p className="text-sm text-gray-500 py-4 text-center">{emptyLabel}</p>;
    return (
        <ul className="divide-y divide-gray-100" data-testid="time-off-list">
            {entries.map(entry => {
                const worker = workers?.find(w => w.id === entry.workerId);
                return (
                    <li key={entry.id} className="py-3 flex items-center gap-3 flex-wrap" data-testid="time-off-item" data-status={entry.status}>
                        {worker && (
                            <div className="w-8 h-8 rounded-full flex items-center justify-center text-white font-semibold text-xs shrink-0" style={{ backgroundColor: worker.color || "var(--color-primary)" }}>
                                {worker.name[0]}
                            </div>
                        )}
                        <div className="flex-1 min-w-[180px]">
                            <div className="text-sm font-medium text-gray-900">
                                {worker ? `${worker.name} · ` : ""}{fmt(entry.startDate)}{entry.endDate !== entry.startDate ? ` → ${fmt(entry.endDate)}` : ""}
                                <span className="text-gray-400 font-normal"> · {t("team.schedule.daysCount", { count: timeOffDays(entry) })}</span>
                            </div>
                            {entry.reason && <div className="text-xs text-gray-500">{entry.reason}</div>}
                            {entry.decisionNote && <div className="text-xs text-gray-400 italic">{entry.decisionNote}</div>}
                        </div>
                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${STATUS_STYLES[entry.status]}`}>{t(`team.schedule.timeOffStatus.${entry.status}`)}</span>
                        {(onDecide || onRemove) && (
                            <div className="flex items-center gap-1">
                                {onDecide && entry.status !== 'approved' && (
                                    <button onClick={() => onDecide(entry, 'approved')} title={t("team.schedule.approve")} data-testid="time-off-approve" className="p-1.5 rounded-lg text-[var(--color-success)] hover:bg-[var(--color-success-light)]">
                                        <Check className="w-4 h-4" />
                                    </button>
                                )}
                                {onDecide && entry.status !== 'rejected' && (
                                    <button onClick={() => onDecide(entry, 'rejected')} title={t("team.schedule.reject")} data-testid="time-off-reject" className="p-1.5 rounded-lg text-[var(--color-warning)] hover:bg-[var(--color-warning-light)]">
                                        <X className="w-4 h-4" />
                                    </button>
                                )}
                                {onRemove && (
                                    <button onClick={() => onRemove(entry)} title={t("common.delete")} data-testid="time-off-delete" className="p-1.5 rounded-lg text-gray-400 hover:text-[var(--color-error)] hover:bg-[var(--color-error-light)]">
                                        <Trash2 className="w-4 h-4" />
                                    </button>
                                )}
                            </div>
                        )}
                    </li>
                );
            })}
        </ul>
    );
}
