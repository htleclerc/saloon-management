import { NextResponse, type NextRequest } from 'next/server';
import { createSupabaseAdmin } from '@/lib/supabase/admin';
import { getPublicSalon, getPublicManagedBooking } from '@/lib/public-booking/server';
import { ManageTokenSchema } from '@/lib/validators/publicBooking.schemas';
import { enforcePublicRateLimit, publicErrorResponse } from '@/lib/public-booking/http';

/**
 * GET /api/public/salons/[slug]/manage/[token]
 *
 * The appointment behind a client self-service link, with what the client may still do.
 */
export async function GET(request: NextRequest, context: { params: Promise<{ slug: string; token: string }> }) {
    const limited = enforcePublicRateLimit(request, 'read');
    if (limited) return limited;
    try {
        const { slug, token } = await context.params;
        const parsedToken = ManageTokenSchema.safeParse(token);
        if (!parsedToken.success) return NextResponse.json({ error: 'Appointment not found' }, { status: 404 });

        const admin = createSupabaseAdmin();
        const payload = await getPublicSalon(admin, slug);
        if (!payload) return NextResponse.json({ error: 'Salon not found' }, { status: 404 });

        const booking = await getPublicManagedBooking(admin, payload, parsedToken.data);
        return NextResponse.json({ salon: payload.salon, booking });
    } catch (error) {
        return publicErrorResponse(error, 'Failed to load appointment');
    }
}
