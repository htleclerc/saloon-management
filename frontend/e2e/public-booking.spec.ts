import { test, expect, type Page } from '@playwright/test';

/**
 * Public booking page (/book/[slug]) end-to-end flow.
 * The public API routes are mocked so the test runs without Supabase or Stripe.
 */

const salonPayload = {
    salon: { id: 1, name: 'Adorable Braids', slug: 'adorable-braids', address: '123 Main St', city: 'Houston', phone: '+1 555 0100', currency: 'USD', timezone: 'America/Chicago' },
    settings: {
        allowOnlineBooking: true, bookingSlotDuration: 30, bookingAdvanceDays: 30,
        depositType: 'percent', depositValue: 25,
        bookingTerms: ['My hair will be washed and blow dried.', 'I understand I am responsible for booking the correct location.'],
        openingHours: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].map(day => ({ day, isOpen: true, openTime: '09:00', closeTime: '18:00' })).concat([{ day: 'sunday', isOpen: false, openTime: '00:00', closeTime: '00:00' }]),
    },
    categories: [{ id: 1, name: 'Knotless braids', displayOrder: 1 }],
    services: [
        { id: 10, categoryId: 1, name: 'Knotless - Medium', description: 'Hair must be freshly washed.', price: 240, duration: 330, addonIds: [100, 101] },
        { id: 11, categoryId: 1, name: 'Knotless - Large', price: 180, duration: 270, addonIds: [100] },
    ],
    addons: [
        { id: 100, name: 'Lower back', extraPrice: 30, extraDuration: 60 },
        { id: 101, name: 'Wash + blow dry', extraPrice: 25, extraDuration: 30 },
    ],
    workers: [{ id: 4, name: 'Kevine', specialties: ['Knotless'] }, { id: 5, name: 'Falone', specialties: [] }],
};

async function mockPublicApi(page: Page, onBooking: (body: Record<string, unknown>) => void) {
    await page.route('**/api/public/salons/adorable-braids', route => route.fulfill({ json: salonPayload }));
    await page.route('**/api/public/salons/adorable-braids/availability**', route => {
        const url = new URL(route.request().url());
        const slots = ['09:00', '09:30', '10:00', '10:30', '11:00', '13:00', '13:30'].map(time => ({ time, available: time !== '10:00', freeWorkerIds: [4, 5] }));
        route.fulfill({ json: { date: url.searchParams.get('date'), slots } });
    });
    await page.route('**/api/public/salons/adorable-braids/bookings', async route => {
        const body = route.request().postDataJSON() as Record<string, unknown>;
        onBooking(body);
        await route.fulfill({
            status: 201,
            json: { bookingId: 77, clientId: 9, status: 'Pending', totalPrice: 270, depositAmount: 67.5, workerId: 4, time: body.time, endTime: '15:30', paymentMode: 'demo' },
        });
    });
}

test.describe('Public booking page', () => {
    test('a client books a service with an extra, a stylist, a slot and pays a deposit (demo)', async ({ page }) => {
        let posted: Record<string, unknown> | null = null;
        await mockPublicApi(page, body => { posted = body; });

        await page.goto('/book/adorable-braids');
        await expect(page.getByTestId('public-booking-page')).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Adorable Braids' })).toBeVisible();

        // 1. Service
        await page.getByRole('button', { name: /Knotless - Medium/ }).click();
        await expect(page.getByTestId('next-button')).toBeEnabled();
        await page.getByTestId('next-button').click();

        // 2. Extras: +$30, +1h
        await expect(page.getByTestId('step-extras')).toBeVisible();
        await page.getByRole('button', { name: /Lower back/ }).click();
        await page.getByTestId('next-button').click();

        // 3. Stylist
        await expect(page.getByTestId('step-stylist')).toBeVisible();
        await page.getByRole('button', { name: /Kevine/ }).click();
        await page.getByTestId('next-button').click();

        // 4. Date & time: an unavailable slot is disabled
        await expect(page.getByTestId('step-schedule')).toBeVisible();
        await expect(page.getByRole('button', { name: '10:00', exact: true })).toBeDisabled();
        await page.getByRole('button', { name: '09:30', exact: true }).click();
        await page.getByTestId('next-button').click();

        // 5. Details, summary, terms
        await expect(page.getByTestId('step-details')).toBeVisible();
        await expect(page.getByTestId('total-price')).toHaveText(/270/);
        await page.getByTestId('first-name').fill('Marie');
        await page.getByTestId('last-name').fill('Dubois');
        await page.getByTestId('phone').fill('+1 555 123 4567');
        await page.getByTestId('email').fill('marie@example.com');
        await expect(page.getByTestId('next-button')).toBeDisabled(); // terms not accepted yet
        for (const box of await page.getByTestId('terms').getByRole('checkbox').all()) await box.check();
        await expect(page.getByTestId('next-button')).toBeEnabled();
        await expect(page.getByTestId('next-button')).toHaveText(/67\.50/);
        await page.getByTestId('next-button').click();

        // 6. Confirmation
        await expect(page.getByTestId('step-done')).toBeVisible();
        await expect(page.getByTestId('step-done')).toContainText('#77');
        expect(posted).not.toBeNull();
        expect(posted!.serviceIds).toEqual([10]);
        expect(posted!.addonIds).toEqual([100]);
        expect(posted!.workerId).toBe(4);
        expect(posted!.time).toBe('09:30');
        expect(posted!.termsAccepted).toBe(true);
        // The salon does not send text reminders: no consent asked, none recorded
        expect(posted!.smsOptIn).toBe(false);
        expect(posted!.locale).toBe('en');
    });

    test('a client can agree to a text reminder when the salon sends some', async ({ page }) => {
        let posted: Record<string, unknown> | null = null;
        await mockPublicApi(page, body => { posted = body; });
        // Registered after the default mock: this salon sends text reminders and has no terms
        await page.route('**/api/public/salons/adorable-braids', route => route.fulfill({
            json: { ...salonPayload, settings: { ...salonPayload.settings, bookingTerms: [], depositType: 'none', depositValue: 0, smsReminders: true } },
        }));

        await page.goto('/book/adorable-braids');
        await page.getByRole('button', { name: /Knotless - Large/ }).click();
        await page.getByTestId('next-button').click();
        await expect(page.getByTestId('step-extras')).toBeVisible();
        await page.getByTestId('next-button').click();
        await expect(page.getByTestId('step-stylist')).toBeVisible();
        await page.getByTestId('next-button').click();
        await page.getByRole('button', { name: '09:30', exact: true }).click();
        await page.getByTestId('next-button').click();

        // The consent is asked, unticked by default
        await expect(page.getByTestId('step-details')).toBeVisible();
        const optIn = page.getByTestId('sms-opt-in').getByRole('checkbox');
        await expect(page.getByTestId('sms-opt-in')).toContainText('Text me a reminder');
        await expect(optIn).not.toBeChecked();

        await page.getByTestId('first-name').fill('Marie');
        await page.getByTestId('last-name').fill('Dubois');
        await page.getByTestId('phone').fill('+1 555 123 4567');
        await optIn.check();
        await page.getByTestId('next-button').click();

        await expect(page.getByTestId('step-done')).toBeVisible();
        expect(posted).not.toBeNull();
        expect(posted!.smsOptIn).toBe(true);
    });

    test('a large catalog opens on categories, with photos, search and foldable descriptions', async ({ page }) => {
        const longDescription = 'Hair must be freshly washed and blow dried.\nBring 5 packs of pre-stretched braiding hair.\nHair is also sold at the salon ($6 per pack).\nNo appointment starting after 5:30 pm.';
        const catalog = {
            ...salonPayload,
            categories: [
                { id: 2, name: 'Knotless braids', displayOrder: 2 },
                { id: 1, name: 'Box braids', displayOrder: 1 },
                { id: 3, name: 'Kids', displayOrder: 3 },
            ],
            services: [
                { id: 10, categoryId: 2, name: 'Knotless - Medium', description: longDescription, imageUrl: '/window.svg', price: 240, duration: 330, addonIds: [100] },
                { id: 11, categoryId: 2, name: 'Knotless - Large', price: 180, duration: 270, addonIds: [] },
                { id: 12, categoryId: 2, name: 'Knotless - Jumbo', price: 150, duration: 210, addonIds: [] },
                { id: 20, categoryId: 1, name: 'Box braids - Small', price: 300, duration: 420, addonIds: [] },
                { id: 21, categoryId: 1, name: 'Box braids - Medium', price: 220, duration: 300, addonIds: [] },
                { id: 30, categoryId: 3, name: 'Kids cornrows', description: 'For children under 10.', price: 70, duration: 90, addonIds: [] },
                { id: 31, categoryId: 3, name: 'Kids box braids', price: 120, duration: 180, addonIds: [] },
                { id: 40, name: 'Touch up', price: 60, duration: 60, addonIds: [] },
            ],
        };
        await page.route('**/api/public/salons/adorable-braids', route => route.fulfill({ json: catalog }));
        await page.goto('/book/adorable-braids');

        // Categories first, in display order, with the service count and lowest price
        const grid = page.getByTestId('category-grid');
        await expect(grid).toBeVisible();
        await expect(grid.getByRole('button')).toHaveText([/Box braids/, /Knotless braids/, /Kids/, /Other services/]);
        await expect(page.getByTestId('category-c2')).toContainText('3 service(s)');
        await expect(page.getByTestId('category-c2')).toContainText('150');
        await expect(page.getByTestId('category-c2').locator('img')).toHaveAttribute('src', '/window.svg');
        await expect(page.getByRole('button', { name: /Knotless - Medium/ })).toHaveCount(0);

        // Open a category: only its services, with photo and folded description
        await page.getByTestId('category-c2').click();
        await expect(page.getByRole('button', { name: /Knotless - Medium/ })).toBeVisible();
        await expect(page.getByRole('button', { name: /Box braids - Small/ })).toHaveCount(0);
        const card = page.getByTestId('service-card-10');
        await expect(card.locator('img')).toHaveAttribute('src', '/window.svg');
        await expect(card.getByRole('button', { name: 'Read more' })).toHaveAttribute('aria-expanded', 'false');
        await card.getByRole('button', { name: 'Read more' }).click();
        await expect(card.getByRole('button', { name: 'Show less' })).toHaveAttribute('aria-expanded', 'true');

        // Select, go back to the categories: the category shows the selection
        await page.getByRole('button', { name: /Knotless - Medium/ }).click();
        await page.getByTestId('back-to-categories').click();
        await expect(page.getByTestId('category-c2')).toContainText('1');
        await expect(page.getByTestId('next-button')).toBeEnabled();

        // Search across the whole catalog
        await page.getByTestId('service-search').fill('kids');
        await expect(page.getByTestId('search-results').getByRole('button', { pressed: false })).toHaveCount(2);
        await page.getByTestId('service-search').fill('zzz');
        await expect(page.getByTestId('search-results')).toContainText('No service matches');
        await page.getByTestId('service-search').fill('');

        // Show everything at once
        await page.getByTestId('show-all-services').click();
        await expect(page.getByRole('button', { name: /Touch up/ })).toBeVisible();
        await expect(page.getByRole('button', { name: /Box braids - Small/ })).toBeVisible();
    });

    test('a service paused over a period is announced and cannot be booked on those dates', async ({ page }) => {
        const isoIn = (days: number): string => {
            const d = new Date();
            d.setDate(d.getDate() + days);
            return `${d.getFullYear()}-${(d.getMonth() + 1).toString().padStart(2, '0')}-${d.getDate().toString().padStart(2, '0')}`;
        };
        const closure = { startDate: isoIn(0), endDate: isoIn(3) };
        const reopening = isoIn(4);
        const catalog = {
            ...salonPayload,
            services: salonPayload.services.map(s => (s.id === 11 ? { ...s, unavailablePeriods: [closure] } : { ...s, unavailablePeriods: [] })),
        };
        const asked: string[] = [];

        await page.route('**/api/public/salons/adorable-braids', route => route.fulfill({ json: catalog }));
        await page.route('**/api/public/salons/adorable-braids/availability**', route => {
            const url = new URL(route.request().url());
            const date = url.searchParams.get('date') || '';
            asked.push(url.searchParams.get('serviceIds') || '');
            const closed = (url.searchParams.get('serviceIds') || '').split(',').includes('11') && date >= closure.startDate && date <= closure.endDate;
            if (closed) {
                route.fulfill({ json: { date, slots: [], closure: { serviceId: 11, serviceName: 'Knotless - Large', ...closure, nextDate: reopening } } });
                return;
            }
            route.fulfill({ json: { date, slots: ['09:00', '09:30'].map(time => ({ time, available: true, freeWorkerIds: [4] })) } });
        });

        await page.goto('/book/adorable-braids');

        // The pause is announced on the service card, only for the paused service
        await expect(page.getByTestId('service-notice-11')).toContainText('Not available from');
        await expect(page.getByTestId('service-notice-10')).toHaveCount(0);

        await page.getByRole('button', { name: /Knotless - Large/ }).click();
        await page.getByTestId('next-button').click();
        await expect(page.getByTestId('step-extras')).toBeVisible();
        await page.getByTestId('next-button').click();
        await expect(page.getByTestId('step-stylist')).toBeVisible();
        await page.getByTestId('next-button').click();

        // Today falls in the pause: no slot, no waitlist, a way out to the first open date
        await expect(page.getByTestId('step-schedule')).toBeVisible();
        await expect(page.getByTestId('service-closure')).toContainText('Knotless - Large is not available from');
        await expect(page.getByTestId('waitlist-panel')).toHaveCount(0);
        await expect(page.getByTestId('next-button')).toBeDisabled();
        expect(asked.at(-1)).toBe('11');

        await page.getByTestId('service-closure-next').click();
        await expect(page.getByTestId('date-input')).toHaveValue(reopening);
        await expect(page.getByTestId('service-closure')).toHaveCount(0);
        await page.getByRole('button', { name: '09:30', exact: true }).click();
        await expect(page.getByTestId('next-button')).toBeEnabled();
    });

    test('shows a friendly message for an unknown salon', async ({ page }) => {
        await page.route('**/api/public/salons/unknown-salon', route => route.fulfill({ status: 404, json: { error: 'Salon not found' } }));
        await page.goto('/book/unknown-salon');
        await expect(page.getByRole('heading')).toContainText(/does not exist|n'existe pas|no existe/);
    });
});
