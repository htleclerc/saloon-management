import { NextResponse, type NextRequest } from 'next/server';
import { createSupabaseAdmin } from '@/lib/supabase/admin';
import { getPublicSalon, createPublicWaitlistEntry } from '@/lib/public-booking/server';
import { PublicWaitlistRequestSchema } from '@/lib/validators/publicBooking.schemas';
import { enforcePublicRateLimit, publicErrorResponse, localeFromRequest } from '@/lib/public-booking/http';
import { loadSalonMailContext, sendWaitlistEmails } from '@/lib/public-booking/emails';

/**
 * POST /api/public/salons/[slug]/waitlist
 *
 * A client asks to be called back for a day with no free slot.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ slug: string }> }) {
    const limited = enforcePublicRateLimit(request, 'write');
    if (limited) return limited;
    try {
        const { slug } = await context.params;
        const body = await request.json().catch(() => null);
        const parsed = PublicWaitlistRequestSchema.safeParse(body);
        if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid request' }, { status: 400 });

        const admin = createSupabaseAdmin();
        const payload = await getPublicSalon(admin, slug);
        if (!payload) return NextResponse.json({ error: 'Salon not found' }, { status: 404 });

        const result = await createPublicWaitlistEntry(admin, payload, parsed.data);

        const ctx = await loadSalonMailContext(admin, payload.salon.id);
        await sendWaitlistEmails({
            payload, ctx, locale: localeFromRequest(request, (body as { locale?: unknown })?.locale),
            result, client: { ...parsed.data.client, email: parsed.data.client.email || undefined }, notes: parsed.data.notes,
            dashboardUrl: `${request.nextUrl.origin}/appointments/waitlist`,
        });

        return NextResponse.json(result, { status: 201 });
    } catch (error) {
        return publicErrorResponse(error, 'Failed to join the waitlist');
    }
}
