/**
 * Public booking rules (client self-service)
 *
 * Pure functions deciding what a client may do from the public link sent after
 * booking: cancel, reschedule. The salon sets the minimum notice in hours.
 */

import type { BookingStatus } from '@/types';

export type SelfServiceDenial = 'past' | 'tooLate' | 'status';

export interface SelfServiceDecision {
    allowed: boolean;
    reason?: SelfServiceDenial;
    /** Hours left before the appointment starts (negative when it has started) */
    hoursUntilStart: number;
}

/** Statuses the client can still act on from the public link */
const OPEN_STATUSES: BookingStatus[] = ['Created', 'Pending', 'Confirmed', 'PendingApproval', 'Rescheduled'];

export const hoursUntil = (date: string, time: string, now: Date): number => {
    const [y, m, d] = date.split('-').map(Number);
    const [hh, mm] = time.slice(0, 5).split(':').map(Number);
    const start = new Date(y, m - 1, d, hh, mm, 0, 0);
    return (start.getTime() - now.getTime()) / (1000 * 60 * 60);
};

/**
 * Can the client cancel or reschedule this appointment right now?
 * The same notice applies to both actions.
 */
export const decideSelfService = (
    booking: { date: string; time: string; status: BookingStatus },
    cancellationHours: number,
    now: Date = new Date()
): SelfServiceDecision => {
    const hoursUntilStart = hoursUntil(booking.date, booking.time, now);
    if (!OPEN_STATUSES.includes(booking.status)) return { allowed: false, reason: 'status', hoursUntilStart };
    if (hoursUntilStart <= 0) return { allowed: false, reason: 'past', hoursUntilStart };
    if (hoursUntilStart < Math.max(0, cancellationHours)) return { allowed: false, reason: 'tooLate', hoursUntilStart };
    return { allowed: true, hoursUntilStart };
};

/**
 * Status of a booking after the client moved it: a confirmed appointment goes back
 * to Rescheduled so the salon re-confirms it; the others keep their status.
 */
export const statusAfterClientReschedule = (status: BookingStatus): BookingStatus =>
    status === 'Confirmed' ? 'Rescheduled' : status;

/**
 * Deposit outcome when the client cancels: a paid deposit is kept by the salon when the
 * notice is shorter than the policy, otherwise it becomes refundable. Pending deposits
 * are simply dropped.
 */
export type DepositOutcome = 'none' | 'refundable' | 'kept' | 'dropped';

export const depositOutcomeOnCancel = (
    depositStatus: string | undefined,
    hoursUntilStart: number,
    cancellationHours: number
): DepositOutcome => {
    if (!depositStatus || depositStatus === 'none' || depositStatus === 'failed' || depositStatus === 'refunded') return 'none';
    if (depositStatus === 'pending') return 'dropped';
    return hoursUntilStart >= Math.max(0, cancellationHours) ? 'refundable' : 'kept';
};
