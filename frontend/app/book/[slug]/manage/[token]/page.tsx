"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AlertCircle, Calendar, CalendarClock, CalendarOff, CheckCircle2, Clock, CreditCard, MapPin, Phone, Scissors, User, XCircle } from "lucide-react";
import { useTranslation } from "@/i18n";
import { formatDurationMinutes } from "@/lib/domain/rules/pricingRules";
import type { PublicManagedBooking, PublicSalon, PublicServiceClosure } from "@/lib/public-booking/server";
import type { AvailabilitySlot } from "@/lib/domain/rules/availabilityRules";
import type { DepositOutcome } from "@/lib/domain/rules/publicBookingRules";

type View = 'details' | 'reschedule' | 'cancel';

const todayIso = (): string => {
    const d = new Date();
    return `${d.getFullYear()}-${(d.getMonth() + 1).toString().padStart(2, '0')}-${d.getDate().toString().padStart(2, '0')}`;
};

export default function ManageBookingPage() {
    const params = useParams();
    const slug = String(params.slug || '');
    const token = String(params.token || '');
    const { t, language } = useTranslation();

    const [salon, setSalon] = useState<PublicSalon | null>(null);
    const [booking, setBooking] = useState<PublicManagedBooking | null>(null);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);

    const [view, setView] = useState<View>('details');
    const [date, setDate] = useState<string>('');
    const [slots, setSlots] = useState<AvailabilitySlot[]>([]);
    const [slotsLoading, setSlotsLoading] = useState(false);
    // Set when one of the booked services is closed on the chosen day
    const [closure, setClosure] = useState<PublicServiceClosure | null>(null);
    const [time, setTime] = useState<string>('');
    const [reason, setReason] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [actionError, setActionError] = useState<string | null>(null);
    const [notice, setNotice] = useState<{ kind: 'rescheduled' | 'cancelled'; depositOutcome?: DepositOutcome } | null>(null);

    const base = `/api/public/salons/${encodeURIComponent(slug)}`;

    useEffect(() => {
        if (!slug || !token) return;
        let cancelled = false;
        setLoading(true);
        fetch(`${base}/manage/${encodeURIComponent(token)}`)
            .then(async (res) => {
                const data = await res.json().catch(() => ({}));
                if (cancelled) return;
                if (!res.ok) {
                    setLoadError(res.status === 404 ? 'notFound' : (data.error || 'error'));
                    return;
                }
                setSalon(data.salon as PublicSalon);
                setBooking(data.booking as PublicManagedBooking);
            })
            .catch(() => { if (!cancelled) setLoadError('error'); })
            .finally(() => { if (!cancelled) setLoading(false); });
        return () => { cancelled = true; };
    }, [slug, token, base]);

    const currency = salon?.currency || 'USD';
    const formatMoney = useCallback((amount: number) => {
        try {
            return new Intl.NumberFormat(language === 'fr' ? 'fr-FR' : language === 'es' ? 'es-ES' : 'en-US', { style: 'currency', currency }).format(amount);
        } catch {
            return `${amount.toFixed(2)} ${currency}`;
        }
    }, [currency, language]);

    const formatDay = useCallback((iso: string) => {
        try {
            return new Intl.DateTimeFormat(language === 'fr' ? 'fr-FR' : language === 'es' ? 'es-ES' : 'en-US', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
        } catch {
            return iso;
        }
    }, [language]);

    const loadSlots = useCallback(async (day: string) => {
        if (!booking) return;
        setSlotsLoading(true);
        setTime('');
        try {
            const q = new URLSearchParams({ date: day, duration: String(booking.duration) });
            if (booking.workerId) q.set('workerId', String(booking.workerId));
            if (booking.serviceIds?.length) q.set('serviceIds', booking.serviceIds.slice(0, 10).join(','));
            const res = await fetch(`${base}/availability?${q.toString()}`);
            const data = await res.json().catch(() => ({ slots: [] }));
            // The booking's own slot is still "taken" from the API point of view; the server ignores it on reschedule
            setSlots(res.ok ? ((data.slots as AvailabilitySlot[]) || []) : []);
            setClosure(res.ok && data.closure ? (data.closure as PublicServiceClosure) : null);
        } catch {
            setSlots([]);
            setClosure(null);
        } finally {
            setSlotsLoading(false);
        }
    }, [booking, base]);

    useEffect(() => {
        if (view === 'reschedule' && date) loadSlots(date);
    }, [view, date, loadSlots]);

    const openReschedule = () => {
        setActionError(null);
        setDate(booking?.date || todayIso());
        setView('reschedule');
    };

    const submitReschedule = async () => {
        if (!date || !time || submitting) return;
        setSubmitting(true);
        setActionError(null);
        try {
            const res = await fetch(`${base}/manage/${encodeURIComponent(token)}/reschedule`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ date, time, locale: language }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setActionError(data.error || t('publicBooking.errors.generic'));
                return;
            }
            setBooking(data.booking as PublicManagedBooking);
            setNotice({ kind: 'rescheduled' });
            setView('details');
        } catch {
            setActionError(t('publicBooking.errors.generic'));
        } finally {
            setSubmitting(false);
        }
    };

    const submitCancel = async () => {
        if (submitting) return;
        setSubmitting(true);
        setActionError(null);
        try {
            const res = await fetch(`${base}/manage/${encodeURIComponent(token)}/cancel`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ reason: reason || undefined, locale: language }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setActionError(data.error || t('publicBooking.errors.generic'));
                return;
            }
            setBooking(data.booking as PublicManagedBooking);
            setNotice({ kind: 'cancelled', depositOutcome: data.depositOutcome as DepositOutcome });
            setView('details');
        } catch {
            setActionError(t('publicBooking.errors.generic'));
        } finally {
            setSubmitting(false);
        }
    };

    const morning = useMemo(() => slots.filter(s => Number(s.time.slice(0, 2)) < 12), [slots]);
    const afternoon = useMemo(() => slots.filter(s => Number(s.time.slice(0, 2)) >= 12), [slots]);

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gray-50">
                <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-[var(--color-primary)]" />
            </div>
        );
    }

    if (loadError || !booking || !salon) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gray-50 p-6" data-testid="manage-not-found">
                <div className="max-w-md text-center space-y-3">
                    <AlertCircle className="w-12 h-12 text-gray-300 mx-auto" />
                    <h1 className="text-xl font-bold text-gray-900">{loadError === 'notFound' ? t('publicBooking.manage.notFound') : t('publicBooking.errors.generic')}</h1>
                    <Link href={`/book/${slug}`} className="inline-block text-[var(--color-primary)] font-bold">{t('publicBooking.manage.bookAgain')}</Link>
                </div>
            </div>
        );
    }

    const isCancelled = booking.status === 'Cancelled';
    const statusLabel = t(`publicBooking.manage.status.${booking.status}`);
    const depositLabel = booking.depositAmount > 0 && booking.depositStatus !== 'none'
        ? t(`publicBooking.manage.deposit.${booking.depositStatus}`, { amount: formatMoney(booking.depositAmount) })
        : '';

    return (
        <div className="min-h-screen bg-gray-50 pb-16" data-testid="manage-booking-page">
            <header className="bg-white border-b border-gray-100">
                <div className="max-w-2xl mx-auto px-4 py-5 flex items-center gap-4">
                    <div className="w-14 h-14 rounded-2xl bg-[var(--color-primary-light)] text-[var(--color-primary)] flex items-center justify-center overflow-hidden shrink-0">
                        {salon.logoUrl ? <img src={salon.logoUrl} alt={salon.name} className="w-full h-full object-cover" /> : <Scissors className="w-7 h-7" />}
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-xl font-black text-gray-900 truncate">{salon.name}</h1>
                        <p className="text-sm text-gray-500 flex flex-wrap items-center gap-x-3 gap-y-1">
                            {(salon.address || salon.city) && <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5" /> {[salon.address, salon.city].filter(Boolean).join(', ')}</span>}
                            {salon.phone && <span className="flex items-center gap-1"><Phone className="w-3.5 h-3.5" /> {salon.phone}</span>}
                        </p>
                    </div>
                </div>
            </header>

            <main className="max-w-2xl mx-auto px-4 py-6 space-y-5">
                {notice && (
                    <div className={`p-4 rounded-2xl border flex items-start gap-3 ${notice.kind === 'cancelled' ? 'bg-gray-100 border-gray-200 text-gray-800' : 'bg-green-50 border-green-200 text-green-900'}`} role="status" data-testid="manage-notice">
                        {notice.kind === 'cancelled' ? <XCircle className="w-5 h-5 mt-0.5 shrink-0" /> : <CheckCircle2 className="w-5 h-5 mt-0.5 shrink-0" />}
                        <div className="text-sm space-y-1">
                            <p className="font-bold">{notice.kind === 'cancelled' ? t('publicBooking.manage.cancelled') : t('publicBooking.manage.rescheduled')}</p>
                            {notice.depositOutcome === 'refundable' && <p>{t('publicBooking.manage.depositRefundable', { amount: formatMoney(booking.depositAmount) })}</p>}
                            {notice.depositOutcome === 'kept' && <p>{t('publicBooking.manage.depositKept', { amount: formatMoney(booking.depositAmount) })}</p>}
                        </div>
                    </div>
                )}

                {/* Appointment card */}
                <section className="bg-white rounded-3xl border border-gray-100 p-6 space-y-4" data-testid="manage-details">
                    <div className="flex items-start justify-between gap-3">
                        <div>
                            <p className="text-xs font-black uppercase tracking-widest text-gray-400">{t('publicBooking.manage.title')}</p>
                            <h2 className="text-2xl font-black text-gray-900">#{booking.bookingId}</h2>
                        </div>
                        <span className={`px-3 py-1 rounded-full text-xs font-bold ${isCancelled ? 'bg-gray-100 text-gray-600' : booking.status === 'Confirmed' ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}`} data-testid="manage-status">
                            {statusLabel}
                        </span>
                    </div>

                    <ul className="space-y-2 text-sm text-gray-800">
                        <li className="flex items-center gap-2"><Calendar className="w-4 h-4 text-[var(--color-primary)]" /> <span data-testid="manage-date">{booking.date} {t('booking.at')} {booking.time}</span></li>
                        <li className="flex items-center gap-2"><Clock className="w-4 h-4 text-[var(--color-primary)]" /> {formatDurationMinutes(booking.duration)}</li>
                        <li className="flex items-center gap-2"><Scissors className="w-4 h-4 text-[var(--color-primary)]" /> {booking.serviceNames.join(', ')}{booking.addonNames.length > 0 ? ` + ${booking.addonNames.join(', ')}` : ''}</li>
                        <li className="flex items-center gap-2"><User className="w-4 h-4 text-[var(--color-primary)]" /> {booking.workerName || t('publicBooking.anyStylist')}</li>
                        {depositLabel && <li className="flex items-center gap-2"><CreditCard className="w-4 h-4 text-[var(--color-primary)]" /> {depositLabel}</li>}
                    </ul>

                    <div className="pt-3 border-t border-gray-100 flex items-center justify-between">
                        <span className="font-bold text-gray-900">{t('publicBooking.total')}</span>
                        <span className="text-2xl font-black text-[var(--color-primary)]">{formatMoney(booking.totalPrice)}</span>
                    </div>

                    {!isCancelled && (
                        <p className="text-xs text-gray-500">
                            {booking.cancellationHours > 0 ? t('publicBooking.manage.policy', { hours: booking.cancellationHours }) : t('publicBooking.manage.policyZero')}
                        </p>
                    )}
                </section>

                {/* Actions */}
                {view === 'details' && !isCancelled && (
                    <section className="space-y-3">
                        {booking.canReschedule ? (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <button type="button" onClick={openReschedule} className="py-3 rounded-2xl bg-[var(--color-primary)] text-white font-bold flex items-center justify-center gap-2 shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] focus-visible:ring-offset-2" data-testid="reschedule-button">
                                    <CalendarClock className="w-5 h-5" /> {t('publicBooking.manage.reschedule')}
                                </button>
                                <button type="button" onClick={() => { setActionError(null); setView('cancel'); }} className="py-3 rounded-2xl bg-white border-2 border-gray-200 text-gray-800 font-bold flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] focus-visible:ring-offset-2" data-testid="cancel-button">
                                    <XCircle className="w-5 h-5" /> {t('publicBooking.manage.cancel')}
                                </button>
                            </div>
                        ) : (
                            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-sm text-amber-900 flex items-start gap-2" data-testid="manage-blocked">
                                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                                <span>
                                    {t(`publicBooking.manage.blocked.${booking.blockedReason || 'status'}`)}
                                    {salon.phone && <> <a href={`tel:${salon.phone}`} className="font-bold underline">{t('publicBooking.manage.callSalon')}</a></>}
                                </span>
                            </div>
                        )}
                    </section>
                )}

                {view === 'reschedule' && (
                    <section className="bg-white rounded-2xl border border-gray-100 p-4 space-y-4" data-testid="reschedule-panel">
                        <h3 className="text-lg font-bold text-gray-900">{t('publicBooking.manage.rescheduleTitle')}</h3>
                        <label className="block">
                            <span className="text-xs font-black uppercase tracking-widest text-gray-400">{t('publicBooking.date')}</span>
                            <input type="date" value={date} min={todayIso()} onChange={(e) => setDate(e.target.value)} className="mt-1 w-full p-3 rounded-xl border border-gray-200 bg-gray-50 font-semibold focus:ring-2 focus:ring-[var(--color-primary)] outline-none" data-testid="reschedule-date" />
                        </label>
                        {slotsLoading ? (
                            <p className="text-sm text-gray-500">{t('common.loading')}</p>
                        ) : closure ? (
                            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900 space-y-2" role="status" data-testid="service-closure">
                                <p className="flex items-start gap-2">
                                    <CalendarOff className="w-4 h-4 mt-0.5 shrink-0" />
                                    <span>
                                        {closure.startDate === closure.endDate
                                            ? t('publicBooking.serviceClosedDay', { service: closure.serviceName, date: formatDay(closure.startDate) })
                                            : t('publicBooking.serviceClosed', { service: closure.serviceName, from: formatDay(closure.startDate), to: formatDay(closure.endDate) })}
                                    </span>
                                </p>
                                <button
                                    type="button"
                                    onClick={() => setDate(closure.nextDate)}
                                    className="px-4 py-2 rounded-xl bg-white border border-amber-300 text-amber-900 font-bold text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] focus-visible:ring-offset-2"
                                    data-testid="service-closure-next"
                                >
                                    {t('publicBooking.serviceClosedNext', { date: formatDay(closure.nextDate) })}
                                </button>
                            </div>
                        ) : slots.length === 0 ? (
                            <p className="text-sm text-gray-500">{t('publicBooking.closedDay')}</p>
                        ) : (
                            <>
                                {[{ label: t('publicBooking.morning'), list: morning }, { label: t('publicBooking.afternoon'), list: afternoon }].filter(g => g.list.length > 0).map(group => (
                                    <div key={group.label}>
                                        <p className="text-xs font-black uppercase tracking-widest text-gray-400 mb-2">{group.label}</p>
                                        <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                                            {group.list.map(slot => (
                                                <button
                                                    key={slot.time}
                                                    type="button"
                                                    disabled={!slot.available}
                                                    aria-pressed={time === slot.time}
                                                    title={slot.available ? undefined : t('publicBooking.slotUnavailable')}
                                                    onClick={() => setTime(slot.time)}
                                                    className={`py-2 rounded-lg text-sm font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] ${time === slot.time ? 'bg-[var(--color-primary)] text-white shadow-md' : slot.available ? 'bg-white border border-gray-200 hover:border-[var(--color-primary)] text-gray-800' : 'bg-gray-100 border border-dashed border-gray-300 text-gray-600 line-through cursor-not-allowed'}`}
                                                >
                                                    {slot.time}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                ))}
                                {slots.every(s => !s.available) && <p className="text-sm text-gray-500">{t('publicBooking.noSlot')}</p>}
                            </>
                        )}
                        {actionError && <p className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700" role="alert">{actionError}</p>}
                        <div className="flex flex-col sm:flex-row gap-3">
                            <button type="button" onClick={() => setView('details')} className="py-3 px-5 rounded-2xl bg-white border-2 border-gray-200 text-gray-800 font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] focus-visible:ring-offset-2">{t('publicBooking.manage.cancelKeep')}</button>
                            <button type="button" disabled={!time || submitting} onClick={submitReschedule} className="flex-1 py-3 rounded-2xl bg-[var(--color-primary)] text-white font-bold disabled:opacity-40 shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] focus-visible:ring-offset-2" data-testid="confirm-reschedule">
                                {time ? t('publicBooking.manage.confirmReschedule', { date, time }) : t('publicBooking.manage.reschedule')}
                            </button>
                        </div>
                    </section>
                )}

                {view === 'cancel' && (
                    <section className="bg-white rounded-2xl border border-gray-100 p-4 space-y-4" data-testid="cancel-panel">
                        <h3 className="text-lg font-bold text-gray-900">{t('publicBooking.manage.cancelTitle')}</h3>
                        <label className="block">
                            <span className="text-xs font-black uppercase tracking-widest text-gray-400">{t('publicBooking.manage.cancelReason')}</span>
                            <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} className="mt-1 w-full p-3 rounded-xl border border-gray-200 bg-gray-50 focus:ring-2 focus:ring-[var(--color-primary)] outline-none" data-testid="cancel-reason" />
                        </label>
                        {actionError && <p className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700" role="alert">{actionError}</p>}
                        <div className="flex flex-col sm:flex-row gap-3">
                            <button type="button" onClick={() => setView('details')} className="flex-1 py-3 rounded-2xl bg-[var(--color-primary)] text-white font-bold shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] focus-visible:ring-offset-2">{t('publicBooking.manage.cancelKeep')}</button>
                            <button type="button" disabled={submitting} onClick={submitCancel} className="py-3 px-5 rounded-2xl bg-white border-2 border-red-200 text-red-700 font-bold disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] focus-visible:ring-offset-2" data-testid="confirm-cancel">{t('publicBooking.manage.cancelConfirm')}</button>
                        </div>
                    </section>
                )}

                <div className="text-center pt-2">
                    <Link href={`/book/${slug}`} className="text-sm font-bold text-[var(--color-primary)]">{t('publicBooking.manage.bookAgain')}</Link>
                </div>
            </main>
        </div>
    );
}
