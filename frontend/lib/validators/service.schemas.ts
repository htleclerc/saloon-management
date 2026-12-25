/**
 * Service & Product Zod Schemas
 */

import { z } from 'zod';
import { nameSchema, salonIdSchema, nonNegativeNumberSchema, positiveIntSchema, isoDateSchema } from './base.schemas';

/** Cover photo: an uploaded file URL, a pasted link, or a data URI in local demo mode. Empty clears it. */
export const serviceImageSchema = z.string().trim().refine(
    (val) => val === '' || /^(https?:\/\/|\/|data:image\/)/i.test(val),
    { message: 'Photo must be an image link (https://...)' }
);

/** Period during which a service cannot be booked */
export const ServiceUnavailabilitySchema = z.object({
    startDate: isoDateSchema,
    endDate: isoDateSchema,
    reason: z.string().trim().max(200, 'Reason must be at most 200 characters').optional(),
}).refine(period => period.endDate >= period.startDate, { message: 'The end date must be on or after the start date' });

export const serviceUnavailablePeriodsSchema = z.array(ServiceUnavailabilitySchema).max(24, 'At most 24 periods per service');

/** Service create */
export const ServiceCreateSchema = z.object({
    salonId: salonIdSchema,
    categoryId: z.number().int().optional(),
    name: nameSchema,
    description: z.string().optional(),
    price: nonNegativeNumberSchema,
    duration: positiveIntSchema,
    icon: z.string().optional(),
    imageUrl: serviceImageSchema.optional(),
    unavailablePeriods: serviceUnavailablePeriodsSchema.optional(),
    isActive: z.boolean().default(true),
});

/** Service update */
export const ServiceUpdateSchema = z.object({
    name: nameSchema.optional(),
    description: z.string().optional(),
    categoryId: z.number().int().optional(),
    price: nonNegativeNumberSchema.optional(),
    duration: positiveIntSchema.optional(),
    icon: z.string().optional(),
    imageUrl: serviceImageSchema.optional(),
    unavailablePeriods: serviceUnavailablePeriodsSchema.optional(),
    isActive: z.boolean().optional(),
});

/** Service add-on create */
export const ServiceAddonCreateSchema = z.object({
    salonId: salonIdSchema,
    name: nameSchema,
    description: z.string().optional(),
    extraPrice: nonNegativeNumberSchema,
    extraDuration: z.number().int().min(0, 'Extra duration must be zero or positive'),
    displayOrder: z.number().int().min(0).default(0),
    isActive: z.boolean().default(true),
});

/** Service add-on update */
export const ServiceAddonUpdateSchema = z.object({
    name: nameSchema.optional(),
    description: z.string().optional(),
    extraPrice: nonNegativeNumberSchema.optional(),
    extraDuration: z.number().int().min(0, 'Extra duration must be zero or positive').optional(),
    displayOrder: z.number().int().min(0).optional(),
    isActive: z.boolean().optional(),
});

/** Product create */
export const ProductCreateSchema = z.object({
    salonId: salonIdSchema,
    name: nameSchema,
    description: z.string().optional(),
    price: nonNegativeNumberSchema,
    stock: z.number().int().min(0, 'Stock must be zero or positive'),
    category: z.string().optional(),
    imageUrl: z.string().optional(),
    sku: z.string().optional(),
    isLinkedToService: z.boolean().default(false),
    linkedServiceId: z.number().int().optional(),
    isActive: z.boolean().default(true),
});

/** Product update */
export const ProductUpdateSchema = ProductCreateSchema.partial();

export type ServiceCreateInput = z.infer<typeof ServiceCreateSchema>;
export type ServiceAddonCreateInput = z.infer<typeof ServiceAddonCreateSchema>;
export type ProductCreateInput = z.infer<typeof ProductCreateSchema>;
