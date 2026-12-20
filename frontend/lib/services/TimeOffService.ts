/**
 * TimeOffService
 *
 * Stylist time off: a manager records days off (approved at once), a stylist
 * asks for days off (pending) and the manager decides. Approved entries remove
 * the stylist from the planning and from online availability.
 */

import { BaseService } from './BaseService';
import type { TimeOffFilters, TimeOffStatus, WorkerTimeOff, WorkerTimeOffCreateData } from '@/types';
import { TimeOffCreateSchema, TimeOffDecisionSchema } from '@/lib/validators';
import { canTransitionTimeOff, overlappingTimeOff } from '@/lib/domain/rules/timeOffRules';

/** Called when a decision is taken, so the caller can notify the stylist */
export type TimeOffDecisionNotifier = (payload: { entry: WorkerTimeOff; status: 'approved' | 'rejected' }) => Promise<void>;

export class TimeOffService extends BaseService {
    async getAll(salonId: number, filters?: TimeOffFilters): Promise<WorkerTimeOff[]> {
        return this.provider.getWorkerTimeOffs(salonId, filters);
    }

    async getById(id: number): Promise<WorkerTimeOff | null> {
        return this.provider.getWorkerTimeOff(id);
    }

    /** Entries overlapping a date range (planning, availability); approved only unless asked otherwise */
    async getForRange(salonId: number, from: string, to: string, options?: { includePending?: boolean }): Promise<WorkerTimeOff[]> {
        const entries = await this.provider.getWorkerTimeOffs(salonId, { from, to });
        return entries.filter(e => e.status === 'approved' || (options?.includePending && e.status === 'pending'));
    }

    /** Requests waiting for a manager decision */
    async getPending(salonId: number): Promise<WorkerTimeOff[]> {
        return this.provider.getWorkerTimeOffs(salonId, { status: 'pending' });
    }

    /**
     * Record a time off. A manager entry is approved immediately; a stylist request stays
     * pending. Refused when it overlaps another approved or pending entry of the stylist.
     */
    async create(data: WorkerTimeOffCreateData, options?: { asRequest?: boolean }): Promise<WorkerTimeOff> {
        const status: TimeOffStatus = options?.asRequest ? 'pending' : (data.status || 'approved');
        TimeOffCreateSchema.parse({ ...data, status });

        const existing = await this.provider.getWorkerTimeOffs(data.salonId, { workerId: data.workerId, from: data.startDate, to: data.endDate });
        const conflicts = overlappingTimeOff(existing, { ...data, status });
        if (conflicts.length > 0) {
            throw new Error(`Time off overlaps an existing entry (${conflicts[0].startDate} to ${conflicts[0].endDate})`);
        }

        const user = data.createdBy || this.getCurrentUser();
        const entry = await this.provider.createWorkerTimeOff({ ...data, status, createdBy: user, updatedBy: user });
        await this.logInteraction('worker', data.workerId, status === 'pending' ? 'time_off_requested' : 'time_off_added', `${data.startDate} to ${data.endDate}`);
        return entry;
    }

    /** Approve or reject an entry, optionally telling the stylist */
    async decide(id: number, decision: { status: 'approved' | 'rejected'; decisionNote?: string }, notify?: TimeOffDecisionNotifier): Promise<WorkerTimeOff> {
        TimeOffDecisionSchema.parse(decision);
        const entry = await this.provider.getWorkerTimeOff(id);
        if (!entry) throw new Error(`Time off ${id} not found`);
        if (!canTransitionTimeOff(entry.status, decision.status)) {
            throw new Error(`Cannot move time off from ${entry.status} to ${decision.status}`);
        }

        if (decision.status === 'approved') {
            const existing = await this.provider.getWorkerTimeOffs(entry.salonId, { workerId: entry.workerId, status: 'approved', from: entry.startDate, to: entry.endDate });
            const conflicts = overlappingTimeOff(existing, entry);
            if (conflicts.length > 0) {
                throw new Error(`Time off overlaps an approved entry (${conflicts[0].startDate} to ${conflicts[0].endDate})`);
            }
        }

        const updated = await this.provider.updateWorkerTimeOff(id, { status: decision.status, decisionNote: decision.decisionNote, updatedBy: this.getCurrentUser() });
        await this.logInteraction('worker', entry.workerId, `time_off_${decision.status}`, `${entry.startDate} to ${entry.endDate}`);

        if (notify) {
            try {
                await notify({ entry: updated, status: decision.status });
            } catch (error) {
                console.warn(`Could not notify worker ${entry.workerId} about time off ${id}`, error);
            }
        }
        return updated;
    }

    async remove(id: number): Promise<void> {
        const entry = await this.provider.getWorkerTimeOff(id);
        await this.provider.deleteWorkerTimeOff(id);
        if (entry) await this.logInteraction('worker', entry.workerId, 'time_off_removed', `${entry.startDate} to ${entry.endDate}`);
    }
}

export const timeOffService = new TimeOffService();
