/**
 * Shared helpers for the public booking API routes
 */

import { NextResponse, type NextRequest } from 'next/server';
import { checkPublicRateLimit, clientIpFromHeaders } from './rateLimit';
import { PublicBookingError } from './server';
import type { EmailLocale } from '@/types/email';

/** 429 response when the caller exceeded the rule, null otherwise */
export function enforcePublicRateLimit(request: NextRequest, rule: 'read' | 'write'): NextResponse | null {
    const decision = checkPublicRateLimit(rule, clientIpFromHeaders(request.headers));
    if (decision.allowed) return null;
    return NextResponse.json(
        { error: 'Too many requests. Please try again in a moment.' },
        { status: 429, headers: { 'Retry-After': String(decision.retryAfterSeconds) } }
    );
}

/** Error mapping shared by the public routes */
export function publicErrorResponse(error: unknown, fallback: string): NextResponse {
    if (error instanceof PublicBookingError) {
        return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error(`${fallback}:`, error);
    return NextResponse.json({ error: fallback }, { status: 500 });
}

/** Locale requested by the public page (body field or Accept-Language), defaults to English */
export function localeFromRequest(request: NextRequest, explicit?: unknown): EmailLocale {
    const candidate = typeof explicit === 'string' ? explicit : (request.headers.get('accept-language') || '').slice(0, 2);
    return candidate === 'fr' || candidate === 'es' ? candidate : 'en';
}
