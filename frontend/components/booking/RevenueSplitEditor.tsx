"use client";

import { useMemo, useState } from "react";
import { Percent, Pencil } from "lucide-react";
import Button from "@/components/ui/Button";
import { useTranslation } from "@/i18n";
import {
    equalShares,
    hasCustomShares,
    proRataShares,
    resolveBookingShares,
    shareAmounts,
    validateBookingShares,
} from "@/lib/domain/rules/revenueSplitRules";
import type { BookingWorkerShare } from "@/types";

interface RevenueSplitEditorProps {
    /** Stylists of the booking, primary first */
    team: { id: number; name: string }[];
    /** Split stored on the booking; absent means the default equal split */
    storedShares?: BookingWorkerShare[];
    /** Booking total, to preview the amount of each stylist */
    total?: number;
    canEdit: boolean;
    formatMoney: (amount: number) => string;
    /** Save the split; an empty list goes back to the default equal split */
    onSave: (shares: BookingWorkerShare[]) => Promise<void>;
}

const toDraft = (shares: BookingWorkerShare[]): Record<number, string> =>
    Object.fromEntries(shares.map(s => [s.workerId, String(s.percentage)]));

const sameSplit = (a: BookingWorkerShare[], b: BookingWorkerShare[]): boolean =>
    a.length === b.length && a.every(s => Math.abs((b.find(x => x.workerId === s.workerId)?.percentage ?? -1) - s.percentage) < 0.005);

/**
 * Revenue split of a shared booking (RG-B09): each stylist's percentage, entered by the
 * manager. Starts from equal shares; the hours worked can be used to compute a pro rata.
 */
export default function RevenueSplitEditor({ team, storedShares, total, canEdit, formatMoney, onSave }: RevenueSplitEditorProps) {
    const { t } = useTranslation();
    const teamIds = useMemo(() => team.map(w => w.id), [team]);
    const current = useMemo(() => resolveBookingShares(teamIds, storedShares), [teamIds, storedShares]);
    const isCustom = hasCustomShares(teamIds, storedShares);

    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState<Record<number, string>>({});
    const [byHours, setByHours] = useState(false);
    const [hours, setHours] = useState<Record<number, string>>({});
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const draftShares: BookingWorkerShare[] = teamIds.map(workerId => ({
        workerId,
        percentage: draft[workerId] === undefined || draft[workerId] === "" ? Number.NaN : Number(draft[workerId]),
    }));
    const draftTotal = Math.round(draftShares.reduce((sum, s) => sum + (Number.isFinite(s.percentage) ? s.percentage : 0), 0) * 100) / 100;
    const draftValid = validateBookingShares(teamIds, draftShares) === null;
    const shown = editing ? draftShares.map(s => ({ ...s, percentage: Number.isFinite(s.percentage) ? s.percentage : 0 })) : current;
    const amounts = shareAmounts(total ?? 0, shown);
    const showAmounts = total !== undefined && total > 0;

    const startEditing = () => {
        setDraft(toDraft(current));
        setHours({});
        setByHours(false);
        setError(null);
        setEditing(true);
    };

    const applyHours = (next: Record<number, string>) => {
        setHours(next);
        const entries = teamIds.map(workerId => ({ workerId, minutes: Math.round((Number(next[workerId]) || 0) * 60) }));
        // Wait for a first duration before replacing the percentages
        if (entries.some(e => e.minutes > 0)) setDraft(toDraft(proRataShares(entries)));
    };

    const save = async () => {
        if (!draftValid || busy) return;
        setBusy(true);
        setError(null);
        try {
            // Equal shares are the default: no need to store them as a manager decision
            await onSave(sameSplit(draftShares, equalShares(teamIds)) ? [] : draftShares);
            setEditing(false);
        } catch (e) {
            setError(e instanceof Error ? e.message : String(e));
        } finally {
            setBusy(false);
        }
    };

    if (team.length < 2) return null;

    return (
        <div className="mt-4 pt-3 border-t border-dashed border-gray-200" data-testid="revenue-split">
            <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-gray-400 uppercase tracking-widest flex items-center gap-2">
                    <Percent className="w-3.5 h-3.5" /> {t("appointments.split.title")}
                </p>
                {canEdit && !editing && (
                    <button
                        type="button"
                        onClick={startEditing}
                        className="flex items-center gap-1 text-xs font-bold text-[var(--color-primary)] hover:opacity-80 transition-opacity rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] focus-visible:ring-offset-2"
                        data-testid="revenue-split-edit"
                    >
                        <Pencil className="w-3 h-3" /> {t("appointments.split.edit")}
                    </button>
                )}
            </div>

            <ul className="space-y-2 mt-2">
                {team.map(worker => {
                    const share = amounts.find(a => a.workerId === worker.id);
                    return (
                        <li key={worker.id} className="flex flex-wrap items-center justify-between gap-2 p-2 bg-gray-50 rounded-lg" data-testid={`revenue-split-row-${worker.id}`}>
                            <span className="font-medium text-gray-700 truncate flex-1 min-w-[7rem]">{worker.name}</span>
                            <span className="flex items-center gap-2 shrink-0 ml-auto">
                                {editing ? (
                                    <>
                                        {byHours && (
                                            <label className="flex items-center gap-1 text-xs text-gray-500">
                                                <input
                                                    type="number"
                                                    min={0}
                                                    step={0.25}
                                                    inputMode="decimal"
                                                    value={hours[worker.id] ?? ""}
                                                    onChange={(e) => applyHours({ ...hours, [worker.id]: e.target.value })}
                                                    aria-label={t("appointments.split.hoursOf", { name: worker.name })}
                                                    className="w-16 p-1.5 text-sm text-right bg-white rounded-lg border border-gray-200 focus:ring-2 focus:ring-[var(--color-primary)] outline-none"
                                                    data-testid={`revenue-split-hours-${worker.id}`}
                                                />
                                                {t("appointments.split.hoursUnit")}
                                            </label>
                                        )}
                                        <label className="flex items-center gap-1 text-sm font-bold text-gray-700">
                                            <input
                                                type="number"
                                                min={0}
                                                max={100}
                                                step={0.01}
                                                inputMode="decimal"
                                                value={draft[worker.id] ?? ""}
                                                onChange={(e) => setDraft({ ...draft, [worker.id]: e.target.value })}
                                                aria-label={t("appointments.split.shareOf", { name: worker.name })}
                                                className="w-20 p-1.5 text-sm text-right bg-white rounded-lg border border-gray-200 focus:ring-2 focus:ring-[var(--color-primary)] outline-none"
                                                data-testid={`revenue-split-input-${worker.id}`}
                                            />
                                            %
                                        </label>
                                    </>
                                ) : (
                                    <span className="text-sm font-bold text-gray-900">{share?.percentage ?? 0}%</span>
                                )}
                                {showAmounts && (
                                    <span className="text-sm font-bold text-[var(--color-primary)] w-20 text-right tabular-nums">{formatMoney(share?.amount ?? 0)}</span>
                                )}
                            </span>
                        </li>
                    );
                })}
            </ul>

            {!editing && (
                <p className="text-[11px] text-gray-400 mt-2" data-testid="revenue-split-hint">
                    {isCustom ? t("appointments.split.customHint") : t("appointments.split.defaultHint")}
                </p>
            )}

            {editing && (
                <div className="mt-3 space-y-3">
                    <p className={`text-xs font-bold ${draftValid ? 'text-green-700' : 'text-red-600'}`} role="status" data-testid="revenue-split-total">
                        {t("appointments.split.total", { total: draftTotal })}
                        {!draftValid && <> — {t("appointments.split.mustBe100")}</>}
                    </p>
                    <div className="flex flex-wrap gap-2">
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => { setDraft(toDraft(equalShares(teamIds))); setByHours(false); }}
                            data-testid="revenue-split-equal"
                        >
                            {t("appointments.split.equal")}
                        </Button>
                        <button
                            type="button"
                            disabled={busy}
                            aria-pressed={byHours}
                            onClick={() => setByHours(!byHours)}
                            className={`px-3 py-1.5 text-sm font-semibold rounded-lg border-2 border-[var(--color-primary)] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] focus-visible:ring-offset-2 ${byHours ? 'bg-[var(--color-primary)] text-white' : 'text-[var(--color-primary)] hover:bg-[var(--color-primary-light)]'}`}
                            data-testid="revenue-split-by-hours"
                        >
                            {t("appointments.split.byHours")}
                        </button>
                    </div>
                    {byHours && <p className="text-[11px] text-gray-400">{t("appointments.split.hoursHint")}</p>}
                    {error && <p className="text-xs text-red-600 font-medium" role="alert">{error}</p>}
                    <div className="flex justify-end gap-2">
                        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setEditing(false)}>
                            {t("common.cancel")}
                        </Button>
                        <Button type="button" size="sm" variant="primary" disabled={!draftValid || busy} onClick={save} data-testid="revenue-split-save">
                            {t("common.save")}
                        </Button>
                    </div>
                </div>
            )}
        </div>
    );
}
