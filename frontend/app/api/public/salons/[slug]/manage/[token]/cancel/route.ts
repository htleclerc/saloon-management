import { NextResponse, type NextRequest } from 'next/server';
import { createSupabaseAdmin } from '@/lib/supabase/admin';
import { getPublicSalon, cancelPublicBooking } from '@/lib/public-booking/server';
import { ManageTokenSchema, PublicCancelRequestSchema } from '@/lib/validators/publicBooking.schemas';
import { enforcePublicRateLimit, publicErrorResponse, localeFromRequest } from '@/lib/public-booking/http';
import { loadSalonMailContext, sendBookingCancelledEmail } from '@/lib/public-booking/emails';

/**
 * POST /api/public/salons/[slug]/manage/[token]/cancel
 *
 * The client cancels their appointment, within the salon cancellation notice.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ slug: string; token: string }> }) {
    const limited = enforcePublicRateLimit(request, 'write');
    if (limited) return limited;
    try {
        const { slug, token } = await context.params;
        const parsedToken = ManageTokenSchema.safeParse(token);
        if (!parsedToken.success) return NextResponse.json({ error: 'Appointment not found' }, { status: 404 });
        const body = await request.json().catch(() => ({}));
        const parsed = PublicCancelRequestSchema.safeParse(body ?? {});
        if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid request' }, { status: 400 });

        const admin = createSupabaseAdmin();
        const payload = await getPublicSalon(admin, slug);
        if (!payload) return NextResponse.json({ error: 'Salon not found' }, { status: 404 });

        const result = await cancelPublicBooking(admin, payload, parsedToken.data, parsed.data.reason);

        const ctx = await loadSalonMailContext(admin, payload.salon.id);
        await sendBookingCancelledEmail({
            payload, ctx, locale: localeFromRequest(request, (body as { locale?: unknown })?.locale),
            booking: result.booking, clientEmail: result.clientEmail, depositOutcome: result.depositOutcome,
            dashboardUrl: `${request.nextUrl.origin}/appointments`,
        });

        return NextResponse.json({ booking: result.booking, depositOutcome: result.depositOutcome });
    } catch (error) {
        return publicErrorResponse(error, 'Failed to cancel appointment');
    }
}
