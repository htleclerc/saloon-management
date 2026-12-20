"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import MainLayout from "@/components/layout/MainLayout";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import { Calendar, Clock, ListPlus, Phone, Mail, User, Trash2, CheckCircle2, PhoneCall, RotateCcw, XCircle, ArrowLeft } from "lucide-react";
import { useAuth, RequirePermission } from "@/context/AuthProvider";
import { useReadOnlyGuard } from "@/components/guards/ReadOnlyGuard";
import { useToast } from "@/context/ToastProvider";
import { useConfirm } from "@/context/ConfirmProvider";
import { useTranslation } from "@/i18n";
import { useCurrency } from "@/hooks/useCurrency";
import { waitlistService, serviceService, workerService } from "@/lib/services";
import { formatDurationMinutes } from "@/lib/domain/rules/pricingRules";
import type { WaitlistEntry, WaitlistStatus, Service, ServiceAddon, SalonWorker } from "@/types";

const STATUS_STYLES: Record<WaitlistStatus, string> = {
    waiting: "bg-amber-100 text-amber-800",
    contacted: "bg-blue-100 text-blue-800",
    booked: "bg-green-100 text-green-800",
    cancelled: "bg-gray-100 text-gray-600",
};

export default function WaitlistPage() {
    const { t } = useTranslation();
    const { format: formatCurrency } = useCurrency();
    const { activeSalonId, canModify } = useAuth();
    const { handleReadOnlyClick } = useReadOnlyGuard();
    const { showToast } = useToast();
    const { confirm } = useConfirm();

    const salonId = activeSalonId ? Number(activeSalonId) : 0;

    const [entries, setEntries] = useState<WaitlistEntry[]>([]);
    const [services, setServices] = useState<Service[]>([]);
    const [addons, setAddons] = useState<ServiceAddon[]>([]);
    const [workers, setWorkers] = useState<SalonWorker[]>([]);
    const [showClosed, setShowClosed] = useState(false);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [bookingIdFor, setBookingIdFor] = useState<number | null>(null);
    const [bookingIdInput, setBookingIdInput] = useState("");

    const load = useCallback(async () => {
        if (!salonId) return;
        setLoading(true);
        setLoadError(null);
        try {
            const [list, svc, add, wk] = await Promise.all([
                waitlistService.getAll(salonId, { includeClosed: true }),
                serviceService.getAll(salonId),
                serviceService.getAddons(salonId),
                workerService.getAll(salonId),
            ]);
            setEntries(list);
            setServices(svc);
            setAddons(add);
            setWorkers(wk);
        } catch (e) {
            console.error("Failed to load waitlist", e);
            setLoadError(t("waitlist.loadError"));
            showToast(t("common.error"), t("waitlist.loadError"), "error");
        } finally {
            setLoading(false);
        }
    }, [salonId, showToast, t]);

    useEffect(() => {
        load();
    }, [load]);

    const visible = useMemo(
        () => entries.filter(e => showClosed || e.status === 'waiting' || e.status === 'contacted'),
        [entries, showClosed]
    );
    const waitingCount = entries.filter(e => e.status === 'waiting').length;

    const describe = (entry: WaitlistEntry): string => {
        const names = entry.serviceIds.map(id => services.find(s => s.id === id)?.name).filter(Boolean) as string[];
        const extras = entry.addonIds.map(id => addons.find(a => a.id === id)?.name).filter(Boolean) as string[];
        return [...names, ...extras.map(x => `+ ${x}`)].join(', ');
    };

    const setStatus = async (entry: WaitlistEntry, status: WaitlistStatus, bookingId?: number) => {
        if (handleReadOnlyClick()) return;
        try {
            const updated = await waitlistService.updateStatus(entry.id, status, bookingId);
            setEntries(prev => prev.map(e => (e.id === entry.id ? updated : e)));
            showToast(t("common.success"), t("waitlist.statusUpdated"), "success");
        } catch (e) {
            showToast(t("common.error"), e instanceof Error ? e.message : t("common.updateError"), "error");
        }
    };

    const confirmBooked = async (entry: WaitlistEntry) => {
        const id = Number(bookingIdInput);
        if (!Number.isInteger(id) || id <= 0) return;
        await setStatus(entry, 'booked', id);
        setBookingIdFor(null);
        setBookingIdInput("");
    };

    const remove = async (entry: WaitlistEntry) => {
        if (handleReadOnlyClick()) return;
        const ok = await confirm({ title: t("waitlist.actions.delete"), message: t("waitlist.deleteConfirm"), type: "error" });
        if (!ok) return;
        try {
            await waitlistService.remove(entry.id);
            setEntries(prev => prev.filter(e => e.id !== entry.id));
            showToast(t("common.success"), t("waitlist.deleted"), "success");
        } catch (e) {
            showToast(t("common.error"), e instanceof Error ? e.message : t("common.deleteError"), "error");
        }
    };

    return (
        <MainLayout>
            <RequirePermission role={["super_admin", "owner", "manager"]}>
                <div className="space-y-6" data-testid="waitlist-page">
                    <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                        <div>
                            <Link href="/appointments" className="text-sm text-gray-500 flex items-center gap-1 mb-2 hover:text-gray-800"><ArrowLeft className="w-4 h-4" /> {t("appointments.title")}</Link>
                            <h1 className="text-3xl font-bold text-gray-900 flex items-center gap-3"><ListPlus className="w-8 h-8 text-[var(--color-primary)]" /> {t("waitlist.title")}</h1>
                            <p className="text-gray-500 mt-1">{t("waitlist.subtitle")}</p>
                        </div>
                        <div className="flex items-center gap-3">
                            <span className="px-3 py-1 rounded-full bg-amber-100 text-amber-800 text-sm font-bold">{t("waitlist.count", { count: waitingCount })}</span>
                            <Button variant="outline" size="sm" onClick={() => setShowClosed(v => !v)}>
                                {showClosed ? t("waitlist.hideClosed") : t("waitlist.showClosed")}
                            </Button>
                        </div>
                    </div>

                    {loading ? (
                        <Card><p className="text-gray-500">{t("common.loading")}</p></Card>
                    ) : loadError ? (
                        <Card>
                            <div className="flex flex-col items-center gap-3 py-6 text-center" role="alert" data-testid="waitlist-load-error">
                                <p className="text-[var(--color-error)] font-semibold">{loadError}</p>
                                <Button variant="outline" size="sm" onClick={() => load()}>{t("common.retry")}</Button>
                            </div>
                        </Card>
                    ) : visible.length === 0 ? (
                        <Card><p className="text-gray-500 text-center py-8">{t("waitlist.empty")}</p></Card>
                    ) : (
                        <div className="space-y-3">
                            {visible.map(entry => {
                                const worker = entry.workerId ? workers.find(w => w.id === entry.workerId) : undefined;
                                return (
                                    <Card key={entry.id} className="p-4 sm:p-5">
                                        <div className="flex flex-col lg:flex-row lg:items-start gap-4">
                                            <div className="flex-1 min-w-0 space-y-2">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${STATUS_STYLES[entry.status]}`}>{t(`waitlist.status.${entry.status}`)}</span>
                                                    <span className="text-xs text-gray-400">{t("waitlist.requested", { date: entry.createdAt.toLocaleDateString() })}</span>
                                                    {entry.bookingId && (
                                                        <Link href={`/appointments/${entry.bookingId}`} className="text-xs font-bold text-[var(--color-primary)] underline">{t("waitlist.bookingLink", { id: entry.bookingId })}</Link>
                                                    )}
                                                </div>
                                                <p className="text-lg font-bold text-gray-900 flex items-center gap-2"><User className="w-4 h-4 text-gray-400" /> {entry.clientName}</p>
                                                <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-600">
                                                    <a href={`tel:${entry.clientPhone}`} className="flex items-center gap-1 hover:text-gray-900"><Phone className="w-3.5 h-3.5" /> {entry.clientPhone}</a>
                                                    {entry.clientEmail && <a href={`mailto:${entry.clientEmail}`} className="flex items-center gap-1 hover:text-gray-900"><Mail className="w-3.5 h-3.5" /> {entry.clientEmail}</a>}
                                                </div>
                                                <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-800">
                                                    <span className="flex items-center gap-1 font-semibold"><Calendar className="w-3.5 h-3.5 text-[var(--color-primary)]" /> {t("waitlist.preferredDate")}: {entry.preferredDate}</span>
                                                    <span className="flex items-center gap-1"><Clock className="w-3.5 h-3.5 text-[var(--color-primary)]" /> {formatDurationMinutes(entry.duration)}</span>
                                                    <span className="flex items-center gap-1"><User className="w-3.5 h-3.5 text-[var(--color-primary)]" /> {worker ? worker.name : t("waitlist.anyStylist")}</span>
                                                </div>
                                                <p className="text-sm text-gray-700">{describe(entry)} <span className="font-black text-[var(--color-primary)]">{formatCurrency(entry.totalPrice)}</span></p>
                                                {entry.notes && <p className="text-sm text-gray-500 italic">{t("waitlist.notes")}: {entry.notes}</p>}
                                            </div>

                                            {canModify && (
                                                <div className="flex flex-wrap lg:flex-col gap-2 lg:w-56 shrink-0">
                                                    {(entry.status === 'waiting' || entry.status === 'contacted') && (
                                                        <>
                                                            {entry.status === 'waiting' && (
                                                                <Button variant="outline" size="sm" onClick={() => setStatus(entry, 'contacted')} className="justify-start"><PhoneCall className="w-4 h-4 mr-2" /> {t("waitlist.actions.contacted")}</Button>
                                                            )}
                                                            <Link href="/appointments/book"><Button variant="primary" size="sm" className="w-full justify-start"><Calendar className="w-4 h-4 mr-2" /> {t("waitlist.actions.book")}</Button></Link>
                                                            {bookingIdFor === entry.id ? (
                                                                <div className="flex gap-2 w-full">
                                                                    <input
                                                                        type="number"
                                                                        min={1}
                                                                        value={bookingIdInput}
                                                                        onChange={(e) => setBookingIdInput(e.target.value)}
                                                                        placeholder={t("waitlist.bookingIdPrompt")}
                                                                        aria-label={t("waitlist.bookingIdPrompt")}
                                                                        autoFocus
                                                                        className="flex-1 min-w-0 px-3 py-2 border border-gray-300 rounded-xl text-sm outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
                                                                    />
                                                                    <Button variant="primary" size="sm" onClick={() => confirmBooked(entry)} disabled={!bookingIdInput}><CheckCircle2 className="w-4 h-4" /></Button>
                                                                </div>
                                                            ) : (
                                                                <Button variant="outline" size="sm" onClick={() => { setBookingIdFor(entry.id); setBookingIdInput(""); }} className="justify-start"><CheckCircle2 className="w-4 h-4 mr-2" /> {t("waitlist.actions.booked")}</Button>
                                                            )}
                                                            <Button variant="outline" size="sm" onClick={() => setStatus(entry, 'cancelled')} className="justify-start text-gray-600"><XCircle className="w-4 h-4 mr-2" /> {t("waitlist.actions.cancel")}</Button>
                                                        </>
                                                    )}
                                                    {entry.status === 'cancelled' && (
                                                        <Button variant="outline" size="sm" onClick={() => setStatus(entry, 'waiting')} className="justify-start"><RotateCcw className="w-4 h-4 mr-2" /> {t("waitlist.actions.reopen")}</Button>
                                                    )}
                                                    <Button variant="outline" size="sm" onClick={() => remove(entry)} className="justify-start text-red-600 border-red-200"><Trash2 className="w-4 h-4 mr-2" /> {t("waitlist.actions.delete")}</Button>
                                                </div>
                                            )}
                                        </div>
                                    </Card>
                                );
                            })}
                        </div>
                    )}
                </div>
            </RequirePermission>
        </MainLayout>
    );
}
