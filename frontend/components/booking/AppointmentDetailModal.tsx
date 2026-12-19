"use client";

import React, { useEffect, useState } from "react";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import { useResponsive } from "@/context/ThemeProvider";
import { useTranslation } from "@/i18n";
import {
    Calendar,
    Clock,
    MessageSquare,
    CheckCircle,
    Plus,
    X,
    Edit,
    Trash2,
    AlertCircle,
    History,
    ChevronRight,
    Users,
    FileText,
    Download
} from "lucide-react";
import { Booking, BookingWorkerShare, Service, BookingInteraction, BookingComment } from "@/types";
import RevenueSplitEditor from "@/components/booking/RevenueSplitEditor";
import { orderTeam } from "@/lib/domain/rules/revenueSplitRules";
import { QRCodeSVG } from "qrcode.react";
import { jsPDF } from "jspdf";
import { UserRole } from "@/context/AuthProvider";
import { canPerformBookingAction } from "@/lib/permissions";
import { useCurrency } from "@/hooks/useCurrency";

interface AppointmentDetailModalProps {
    isOpen: boolean;
    onClose: () => void;
    appointment: Booking | null;
    servicesList: { id: number; name: string; price: number }[];
    onCancel: (id: number) => void;
    onEdit: (appointment: Booking, targetStep?: number) => void;
    onConfirm?: (id: number) => void;
    onApproveReschedule?: (id: number) => void;
    onRejectReschedule?: (id: number, reason?: string) => void;
    userRole?: string;
    isAdminModified?: boolean;
    isAdmin?: boolean;
    /** Salon stylists, to add an assistant on a shared booking */
    workersList?: { id: number; name: string }[];
    /** Replace the team of the booking (manager). Rejects with a message when a stylist is busy. */
    onUpdateWorkers?: (id: number, workerIds: number[]) => Promise<void>;
    /** Save the revenue split of a shared booking (manager); an empty list restores equal shares */
    onUpdateShares?: (id: number, shares: BookingWorkerShare[]) => Promise<void>;
}

export default function AppointmentDetailModal({
    isOpen,
    onClose,
    appointment,
    servicesList,
    onCancel,
    onEdit,
    onConfirm,
    onApproveReschedule,
    onRejectReschedule,
    userRole,
    isAdminModified = false,
    isAdmin = false,
    workersList = [],
    onUpdateWorkers,
    onUpdateShares
}: AppointmentDetailModalProps) {
    const [showFullHistory, setShowFullHistory] = useState(false);
    const [workerToAdd, setWorkerToAdd] = useState<string>("");
    const [teamBusy, setTeamBusy] = useState(false);
    const [teamError, setTeamError] = useState<string | null>(null);
    const { isMobile } = useResponsive();
    const { t } = useTranslation();
    const { format: formatCurrency } = useCurrency();

    // Body scroll lock
    useEffect(() => {
        if (isOpen) {
            document.body.style.overflow = 'hidden';
        } else {
            document.body.style.overflow = 'unset';
        }
        return () => {
            document.body.style.overflow = 'unset';
        };
    }, [isOpen]);

    if (!isOpen || !appointment) return null;

    const isStaff = isAdmin || userRole === 'manager' || userRole === 'admin';
    const isClientRole = userRole === 'client';

    // Simplified roles and permission checks using centralized rules
    const role = userRole as UserRole || (isAdmin ? "admin" : "client");

    const canConfirm = canPerformBookingAction(appointment, "confirm", role);
    const canEdit = canPerformBookingAction(appointment, "edit", role);
    const canCancel = canPerformBookingAction(appointment, "cancel", role);
    const canApprove = canPerformBookingAction(appointment, "approve_reschedule", role);
    const canReject = canPerformBookingAction(appointment, "reject_reschedule", role);
    const canManageTeam = canPerformBookingAction(appointment, "manage_team", role);
    const canViewInvoice = canPerformBookingAction(appointment, "view_invoice", role, !!appointment.incomeId);
    const clientAction = {
        canView: canApprove || canReject,
    };
    const manageTeam = {
        canView: canManageTeam,
    };

    const salonName = "Demo Salon"; // In a real app, this would be looked up

    // Total to split: the stored one when it is a real amount (list pages pass a formatted label,
    // older bookings have none), otherwise the catalog prices plus the add-on snapshots
    const cataloguedTotal = (appointment.serviceIds || []).reduce((sum: number, id: number) => sum + Number(servicesList.find(s => s.id === id)?.price || 0), 0)
        + (appointment.addons || []).reduce((sum: number, addon) => sum + Number(addon.priceSnapshot || 0), 0);
    const bookingTotal = typeof appointment.totalPrice === "number" && appointment.totalPrice > 0 ? appointment.totalPrice : cataloguedTotal;

    return (
        <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-start justify-center md:items-center z-[70] p-4 overflow-y-auto animate-in fade-in"
            onClick={onClose}
        >
            <Card
                className="w-full max-w-2xl my-auto overflow-hidden shadow-2xl animate-in zoom-in-95 slide-in-from-bottom-4 duration-300"
                onClick={(e: any) => e.stopPropagation()}
            >
                {/* Status Banner */}
                <div className={`p-4 flex items-center justify-between ${appointment.status === 'Confirmed' ? 'bg-success' :
                    appointment.status === 'Cancelled' ? 'bg-error' :
                        appointment.status === 'PendingApproval' ? 'bg-warning animate-pulse' :
                            'bg-warning'
                    } text-white`}>
                    <div className="flex items-center gap-2">
                        <div className="p-2 bg-white/20 rounded-lg">
                            {appointment.status === 'Confirmed' ? <CheckCircle className="w-5 h-5" /> :
                                appointment.status === 'Cancelled' ? <X className="w-5 h-5" /> :
                                    <Clock className="w-5 h-5" />}
                        </div>
                        <span className="font-bold uppercase tracking-widest text-sm">
                            {t("appointments.statusBanner", {
                                status: t(`appointments.${appointment.status.charAt(0).toLowerCase()}${appointment.status.slice(1)}`)
                            })}
                        </span>
                    </div>
                    <button onClick={onClose} className="p-2 hover:bg-white/10 rounded-full transition-colors">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <div className="p-6 md:p-8 space-y-6 relative">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div className="space-y-4">
                            <div className="space-y-1">
                                <p className="text-xs font-bold text-gray-400 uppercase tracking-widest">{t("appointments.when")}</p>
                                <div className="flex items-center gap-3 text-gray-900">
                                    <Calendar className="w-5 h-5 text-[var(--color-primary)]" />
                                    <span className="text-lg font-bold">{appointment.date}</span>
                                </div>
                                <div className="flex items-center gap-3 text-gray-900">
                                    <Clock className="w-5 h-5 text-[var(--color-primary)]" />
                                    <span className="text-lg font-bold">{appointment.time} - {appointment.endTime}</span>
                                </div>
                            </div>

                            <div className="space-y-1">
                                <p className="text-xs font-bold text-gray-400 uppercase tracking-widest">{t("appointments.where")}</p>
                                <p className="text-lg font-bold text-gray-900">{salonName}</p>
                                <p className="text-sm text-gray-500 italic">{t("appointments.centralLocation")}</p>
                            </div>

                            <div className="space-y-1">
                                <p className="text-xs font-bold text-gray-400 uppercase tracking-widest">{t("appointments.client")}</p>
                                <p className="text-lg font-bold text-gray-900">{appointment.clientName}</p>
                                {appointment.clientPhone && <p className="text-sm text-gray-500">{appointment.clientPhone}</p>}
                            </div>
                        </div>

                        <div className="space-y-4 border-l border-gray-100 md:pl-6">
                            <p className="text-xs font-bold text-gray-400 uppercase tracking-widest">{t("appointments.services")}</p>
                            <div className="space-y-2">
                                {appointment.serviceIds?.map((sid: number) => {
                                    const service = servicesList.find(s => s.id === sid);
                                    return (
                                        <div key={sid} className="flex items-center justify-between p-2 bg-gray-50 rounded-lg">
                                            <span className="font-medium text-gray-700">{service?.name || t("common.service")}</span>
                                            <span className="font-bold text-[var(--color-primary)]">{formatCurrency(service?.price || 0)}</span>
                                        </div>
                                    );
                                })}
                                {appointment.addons && appointment.addons.length > 0 && (
                                    <>
                                        <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest pt-1">{t("appointments.extras")}</p>
                                        {appointment.addons.map((addon) => (
                                            <div key={addon.addonId} className="flex items-center justify-between p-2 bg-gray-50 rounded-lg">
                                                <span className="font-medium text-gray-700">+ {addon.name}</span>
                                                <span className="font-bold text-[var(--color-primary)]">+{formatCurrency(addon.priceSnapshot)}</span>
                                            </div>
                                        ))}
                                    </>
                                )}
                            </div>

                            {/* Team: booked stylist + assistants (shared long services) */}
                            <div className="pt-3 border-t border-gray-100">
                                <p className="text-xs font-bold text-gray-400 uppercase tracking-widest flex items-center gap-2">
                                    <Users className="w-3.5 h-3.5" /> {t("appointments.team.title")}
                                </p>
                                <div className="space-y-2 mt-2">
                                    {(appointment.workerIds || []).length === 0 && (
                                        <p className="text-sm text-gray-400 italic">{t("appointments.team.none")}</p>
                                    )}
                                    {(appointment.workerIds || []).map((wid: number) => {
                                        const worker = workersList.find(w => w.id === wid);
                                        const isPrimary = (appointment.primaryWorkerId ?? appointment.workerIds?.[0]) === wid;
                                        return (
                                            <div key={wid} className="flex items-center justify-between p-2 bg-gray-50 rounded-lg gap-2">
                                                <span className="font-medium text-gray-700 truncate">{worker?.name || `#${wid}`}</span>
                                                <span className="flex items-center gap-2 shrink-0">
                                                    <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${isPrimary ? 'bg-[var(--color-primary-light)] text-[var(--color-primary)]' : 'bg-gray-200 text-gray-600'}`}>
                                                        {isPrimary ? t("appointments.team.primary") : t("appointments.team.assistant")}
                                                    </span>
                                                    {manageTeam.canView && onUpdateWorkers && !isPrimary && (
                                                        <button
                                                            type="button"
                                                            disabled={teamBusy}
                                                            onClick={async () => {
                                                                setTeamError(null); setTeamBusy(true);
                                                                try { await onUpdateWorkers(appointment.id, (appointment.workerIds || []).filter((id: number) => id !== wid)); }
                                                                catch (e) { setTeamError(e instanceof Error ? e.message : String(e)); }
                                                                finally { setTeamBusy(false); }
                                                            }}
                                                            className="text-gray-400 hover:text-red-500 transition-colors"
                                                            title={t("appointments.team.remove")}
                                                        >
                                                            <X className="w-4 h-4" />
                                                        </button>
                                                    )}
                                                </span>
                                            </div>
                                        );
                                    })}
                                </div>
                                {manageTeam.canView && onUpdateWorkers && (
                                    <div className="mt-3 space-y-2">
                                        <div className="flex items-center gap-2">
                                            <select
                                                value={workerToAdd}
                                                onChange={(e) => setWorkerToAdd(e.target.value)}
                                                disabled={teamBusy}
                                                className="flex-1 p-2 text-sm bg-gray-50 rounded-lg border border-gray-200 focus:ring-2 focus:ring-[var(--color-primary)] outline-none"
                                            >
                                                <option value="">{t("appointments.team.selectWorker")}</option>
                                                {workersList.filter(w => !(appointment.workerIds || []).includes(w.id)).map(w => (
                                                    <option key={w.id} value={String(w.id)}>{w.name}</option>
                                                ))}
                                            </select>
                                            <Button
                                                size="sm"
                                                variant="primary"
                                                disabled={!workerToAdd || teamBusy}
                                                onClick={async () => {
                                                    setTeamError(null); setTeamBusy(true);
                                                    try {
                                                        await onUpdateWorkers(appointment.id, [...(appointment.workerIds || []), Number(workerToAdd)]);
                                                        setWorkerToAdd("");
                                                    } catch (e) {
                                                        setTeamError(e instanceof Error ? e.message : String(e));
                                                    } finally { setTeamBusy(false); }
                                                }}
                                            >
                                                <Plus className="w-4 h-4" /> {t("appointments.team.add")}
                                            </Button>
                                        </div>
                                        {teamError ? (
                                            <p className="text-xs text-red-600 font-medium">{teamError}</p>
                                        ) : (
                                            <p className="text-[11px] text-gray-400">{t("appointments.team.busyHint")}</p>
                                        )}
                                    </div>
                                )}
                                {manageTeam.canView && !onUpdateWorkers && (
                                    <button
                                        onClick={() => onEdit(appointment, 3)}
                                        className="flex items-center gap-2 text-xs font-bold text-[var(--color-primary)] hover:opacity-80 transition-opacity mt-3"
                                    >
                                        <Users className="w-3.5 h-3.5" />
                                        {t("appointments.manageTeam")}
                                    </button>
                                )}

                                {/* Revenue split between the stylists of a shared booking (managers only) */}
                                {manageTeam.canView && onUpdateShares && (
                                    <RevenueSplitEditor
                                        key={`${appointment.id}-${orderTeam(appointment.workerIds || [], appointment.primaryWorkerId).join('-')}`}
                                        team={orderTeam(appointment.workerIds || [], appointment.primaryWorkerId).map((wid: number) => ({
                                            id: wid,
                                            name: workersList.find(w => w.id === wid)?.name || `#${wid}`,
                                        }))}
                                        storedShares={appointment.workerShares}
                                        total={bookingTotal}
                                        canEdit
                                        formatMoney={formatCurrency}
                                        onSave={(shares) => onUpdateShares(appointment.id, shares)}
                                    />
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Interaction History (Staff only) */}
                    {isStaff && appointment.interactionHistory && appointment.interactionHistory.length > 0 && (
                        <div className="space-y-2 relative">
                            <div className="flex items-center justify-between">
                                <p className="text-xs font-bold text-gray-400 uppercase tracking-widest">{t("appointments.auditTrail")}</p>
                                {(appointment.interactionHistory.length > 5 || isMobile) && (
                                    <button
                                        onClick={() => setShowFullHistory(true)}
                                        className="text-xs font-bold text-[var(--color-primary)] hover:opacity-80 flex items-center gap-1 transition-opacity"
                                    >
                                        <History className="w-3 h-3" />
                                        {isMobile ? t("appointments.viewHistory") : t("appointments.viewAll")}
                                    </button>
                                )}
                            </div>

                            {!isMobile && (
                                <div className="space-y-2">
                                    {appointment.interactionHistory.slice(-5).reverse().map((interaction: BookingInteraction) => (
                                        <div key={interaction.id} className="text-xs flex justify-between gap-4 border-b border-gray-50 pb-1">
                                            <span className="text-gray-500">{new Date(interaction.timestamp).toLocaleString()}</span>
                                            <span className="font-medium text-gray-700">{interaction.action} {t("appointments.by")} {interaction.user}</span>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}

                    {/* Financial Documents (NEW) */}
                    {appointment.incomeId && (
                        <div className="bg-blue-50 p-4 rounded-xl border border-blue-100 flex flex-col md:flex-row items-center justify-between gap-4">
                            <div className="flex items-center gap-3">
                                <div className="p-2 bg-blue-100 rounded-lg">
                                    <FileText className="w-5 h-5 text-blue-600" />
                                </div>
                                <div>
                                    <h4 className="font-bold text-blue-900 text-sm italic">{t("appointments.serviceInvoiceAvailable")}</h4>
                                    <p className="text-[10px] text-blue-500 uppercase font-bold tracking-tight">{t("appointments.statusReady")}</p>
                                </div>
                            </div>
                            <div className="flex items-center gap-4">
                                <Button size="sm" variant="outline" className="border-blue-200 text-blue-700 hover:bg-white text-xs px-3">
                                    <Download className="w-3.5 h-3.5 mr-2" /> {t("appointments.pdfInvoice")}
                                </Button>
                                <div className="bg-white p-1 rounded shadow-sm">
                                    <QRCodeSVG value={`https://saloon.app/client/invoices/${appointment.incomeId}`} size={48} />
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Staff Comments */}
                    {appointment.comments && appointment.comments.length > 0 && (
                        <div className="bg-[var(--color-primary-light)] p-4 rounded-xl space-y-3">
                            <h4 className="flex items-center gap-2 font-bold text-[var(--color-primary)]">
                                <MessageSquare className="w-4 h-4" />
                                {isAdmin ? t("appointments.internalComments") : t("appointments.messagesFromTeam")}
                            </h4>
                            <div className="space-y-3">
                                {appointment.comments.map((comment: BookingComment) => (
                                    <div key={comment.id} className="bg-white p-3 rounded-lg shadow-sm border border-[var(--color-primary-light)]">
                                        <div className="flex items-center justify-between mb-1">
                                            <span className="font-bold text-xs text-[var(--color-primary)]">{comment.user}</span>
                                            <span className="text-[10px] text-gray-400">
                                                {new Date(comment.timestamp).toLocaleDateString()}
                                            </span>
                                        </div>
                                        <p className="text-sm text-gray-700">{comment.text}</p>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Full History Overlay - Now placed correctly to cover the whole content area */}
                    {showFullHistory && isStaff && (
                        <div className="absolute inset-0 bg-white z-20 flex flex-col p-6 md:p-8 animate-in slide-in-from-bottom-2 duration-300">
                            <div className="flex items-center justify-between mb-6 border-b border-gray-100 pb-3">
                                <div className="flex items-center gap-3">
                                    <div className="p-2 bg-[var(--color-primary-light)] rounded-lg">
                                        <History className="w-5 h-5 text-[var(--color-primary)]" />
                                    </div>
                                    <div>
                                        <h3 className="font-bold text-gray-900">{t("appointments.auditTrail")}</h3>
                                        <p className="text-xs text-gray-500">{t("appointments.fullHistory")}</p>
                                    </div>
                                </div>
                                <button
                                    onClick={() => setShowFullHistory(false)}
                                    className="p-2 hover:bg-gray-100 rounded-full transition-colors"
                                >
                                    <X className="w-5 h-5 text-gray-400" />
                                </button>
                            </div>
                            <div className="flex-1 overflow-y-auto space-y-4 pr-2 scrollbar-thin scrollbar-thumb-gray-200">
                                {appointment.interactionHistory?.slice().reverse().map((interaction: BookingInteraction) => (
                                    <div key={interaction.id} className="flex gap-4 border-b border-gray-50 pb-3">
                                        <div className="text-[10px] text-gray-400 font-mono w-24 flex-shrink-0 pt-0.5">
                                            {new Date(interaction.timestamp).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
                                        </div>
                                        <div className="text-sm">
                                            <p className="text-gray-800 leading-tight">
                                                {interaction.action}
                                            </p>
                                            <p className="text-[10px] mt-1 font-bold text-[var(--color-primary)] uppercase tracking-wider">
                                                {t("appointments.By")} {interaction.user}
                                            </p>
                                        </div>
                                    </div>
                                ))}
                            </div>
                            <div className="pt-6 mt-4 border-t border-gray-100">
                                <Button
                                    variant="outline"
                                    className="w-full border-[var(--color-primary-light)] text-[var(--color-primary)] font-bold py-3"
                                    onClick={() => setShowFullHistory(false)}
                                >
                                    {t("appointments.backToDetails")}
                                </Button>
                            </div>
                        </div>
                    )}

                    {/* Actions */}
                    <div className="flex flex-col sm:flex-row gap-3 pt-4">
                        {clientAction.canView && (
                            <>
                                <Button
                                    variant="success"
                                    className="flex-1 gap-2 font-bold"
                                    onClick={() => onApproveReschedule && onApproveReschedule(appointment.id)}
                                >
                                    <CheckCircle className="w-4 h-4" />
                                    {t("appointments.approveReschedule")}
                                </Button>
                                <Button
                                    variant="danger"
                                    className="flex-1 gap-2 font-bold"
                                    onClick={() => onRejectReschedule && onRejectReschedule(appointment.id, t("appointments.rejectedByClient"))}
                                >
                                    <X className="w-4 h-4" />
                                    {t("appointments.reject")}
                                </Button>
                            </>
                        )}

                        {canConfirm && onConfirm && appointment.status === 'Pending' && (
                            <Button
                                variant="success"
                                className="flex-1 gap-2 font-bold"
                                onClick={() => onConfirm(appointment.id)}
                                disabled={!canConfirm}
                            >
                                <CheckCircle className="w-4 h-4" />
                                {!canConfirm ? t("appointments.actionUnavailable") : t("appointments.confirmAppointment")}
                            </Button>
                        )}
                        {canEdit && (
                            <Button
                                variant="outline"
                                className="flex-1 border-[var(--color-primary-light)] text-[var(--color-primary)] gap-2 font-bold"
                                onClick={() => onEdit(appointment)}
                                disabled={!canEdit}
                            >
                                <Edit className="w-4 h-4" />
                                {isAdmin ? t("appointments.editAppointment") : t("appointments.modifyAppointment")}
                            </Button>
                        )}
                        {canCancel && (
                            <Button
                                variant="danger"
                                className="flex-1 gap-2 font-bold"
                                onClick={() => onCancel(appointment.id)}
                                disabled={!canCancel}
                            >
                                <Trash2 className="w-4 h-4" />
                                {isAdmin ? t("appointments.cancelAppointment") : t("appointments.cancelBooking")}
                            </Button>
                        )}
                    </div>

                    <div className="flex items-center gap-2 justify-center text-xs text-gray-400 italic">
                        <AlertCircle className="w-3 h-3" />
                        {isAdmin ? t("appointments.changesLogged") : t("appointments.cancellation24h")}
                    </div>
                </div>
            </Card>
        </div>
    );
}
