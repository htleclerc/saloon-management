/**
 * Stylist time off Zod schemas
 */

import { z } from 'zod';
import { isoDateSchema } from './base.schemas';

export const TimeOffStatusSchema = z.enum(['pending', 'approved', 'rejected']);

export const TimeOffCreateSchema = z.object({
    salonId: z.number().int().positive(),
    workerId: z.number().int().positive(),
    startDate: isoDateSchema,
    endDate: isoDateSchema,
    reason: z.string().trim().max(500).optional(),
    status: TimeOffStatusSchema.optional(),
}).refine(data => data.endDate >= data.startDate, { message: 'End date must be on or after the start date', path: ['endDate'] });

export const TimeOffDecisionSchema = z.object({
    status: z.enum(['approved', 'rejected']),
    decisionNote: z.string().trim().max(500).optional(),
});

export type TimeOffCreateInput = z.infer<typeof TimeOffCreateSchema>;
export type TimeOffDecisionInput = z.infer<typeof TimeOffDecisionSchema>;
