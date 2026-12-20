"use client";

import Link from "next/link";
import { Users } from "lucide-react";
import { useTranslation } from "@/i18n";
import { getBookingStatusColor } from "@/lib/constants/bookingStatus";
import type { ScheduleBlock } from "@/lib/domain/rules/scheduleRules";

interface ScheduleBlockCardProps {
    block: ScheduleBlock;
    /** Names of the other stylists on the booking, resolved by the caller */
    sharedWithNames?: string[];
    compact?: boolean;
    className?: string;
    style?: React.CSSProperties;
}

/** One booking on a stylist timeline; links to the appointment detail */
export default function ScheduleBlockCard({ block, sharedWithNames = [], compact = false, className = "", style }: ScheduleBlockCardProps) {
    const { t } = useTranslation();
    return (
        <Link
            href={`/appointments/${block.bookingId}`}
            data-testid="schedule-block"
            title={t("team.schedule.openAppointment")}
            style={style}
            className={`block rounded-lg border border-white/60 shadow-sm px-2 py-1 overflow-hidden hover:shadow-md hover:-translate-y-px transition-all ${getBookingStatusColor(block.status)} ${className}`}
        >
            <div className="flex items-center justify-between gap-1 text-[11px] font-semibold leading-tight">
                <span>{block.time} - {block.endTime}</span>
                {!block.isPrimary && <span className="uppercase tracking-wider text-[9px] opacity-80">{t("team.schedule.assistant")}</span>}
            </div>
            <div className="text-xs font-bold truncate leading-tight">{block.clientName || t("team.schedule.unknownClient")}</div>
            {!compact && sharedWithNames.length > 0 && (
                <div className="flex items-center gap-1 text-[10px] opacity-80 truncate">
                    <Users className="w-3 h-3 shrink-0" />
                    {t("team.schedule.sharedWith", { names: sharedWithNames.join(", ") })}
                </div>
            )}
        </Link>
    );
}
