/**
 * Waitlist Zod schemas (salon side)
 */

import { z } from 'zod';
import { isoDateSchema } from './base.schemas';

export const WaitlistStatusSchema = z.enum(['waiting', 'contacted', 'booked', 'cancelled']);

export const WaitlistEntryCreateSchema = z.object({
    salonId: z.number().int().positive(),
    clientId: z.number().int().positive().optional(),
    clientName: z.string().trim().min(1, 'Client name is required').max(255),
    clientPhone: z.string().trim().min(1, 'Client phone is required').max(50),
    clientEmail: z.string().trim().email('Invalid email format').max(255).optional().or(z.literal('')),
    preferredDate: isoDateSchema,
    workerId: z.number().int().positive().optional(),
    serviceIds: z.array(z.number().int().positive()).min(1, 'Select at least one service'),
    addonIds: z.array(z.number().int().positive()).default([]),
    duration: z.number().int().min(0),
    totalPrice: z.number().min(0),
    notes: z.string().trim().max(1000).optional(),
    status: WaitlistStatusSchema.optional(),
});

export const WaitlistEntryUpdateSchema = z.object({
    status: WaitlistStatusSchema.optional(),
    notes: z.string().trim().max(1000).optional(),
    bookingId: z.number().int().positive().optional(),
    preferredDate: isoDateSchema.optional(),
    workerId: z.number().int().positive().optional(),
});

export type WaitlistEntryCreateInput = z.infer<typeof WaitlistEntryCreateSchema>;
export type WaitlistEntryUpdateInput = z.infer<typeof WaitlistEntryUpdateSchema>;
