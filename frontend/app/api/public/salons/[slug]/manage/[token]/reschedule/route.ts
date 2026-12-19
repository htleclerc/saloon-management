import { NextResponse, type NextRequest } from 'next/server';
import { createSupabaseAdmin } from '@/lib/supabase/admin';
import { getPublicSalon, reschedulePublicBooking } from '@/lib/public-booking/server';
import { ManageTokenSchema, PublicRescheduleRequestSchema } from '@/lib/validators/publicBooking.schemas';
import { enforcePublicRateLimit, publicErrorResponse, localeFromRequest } from '@/lib/public-booking/http';
import { loadSalonMailContext, sendBookingRescheduledEmail } from '@/lib/public-booking/emails';

/**
 * POST /api/public/salons/[slug]/manage/[token]/reschedule  { date, time }
 *
 * The client moves their appointment to another free slot (same services, same stylist).
 */
export async function POST(request: NextRequest, context: { params: Promise<{ slug: string; token: string }> }) {
    const limited = enforcePublicRateLimit(request, 'write');
    if (limited) return limited;
    try {
        const { slug, token } = await context.params;
        const parsedToken = ManageTokenSchema.safeParse(token);
        if (!parsedToken.success) return NextResponse.json({ error: 'Appointment not found' }, { status: 404 });
        const body = await request.json().catch(() => null);
        const parsed = PublicRescheduleRequestSchema.safeParse(body);
        if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid request' }, { status: 400 });

        const admin = createSupabaseAdmin();
        const payload = await getPublicSalon(admin, slug);
        if (!payload) return NextResponse.json({ error: 'Salon not found' }, { status: 404 });

        const result = await reschedulePublicBooking(admin, payload, parsedToken.data, parsed.data);

        const ctx = await loadSalonMailContext(admin, payload.salon.id);
        const origin = request.nextUrl.origin;
        await sendBookingRescheduledEmail({
            payload, ctx, locale: localeFromRequest(request, (body as { locale?: unknown })?.locale),
            booking: result.booking, clientEmail: result.clientEmail,
            manageUrl: `${origin}/book/${slug}/manage/${parsedToken.data}`,
            dashboardUrl: `${origin}/appointments`,
            previous: { date: result.previousDate, time: result.previousTime },
        });

        return NextResponse.json({ booking: result.booking });
    } catch (error) {
        return publicErrorResponse(error, 'Failed to reschedule appointment');
    }
}
