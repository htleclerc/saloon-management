import { test, expect, type Page } from '@playwright/test';

/**
 * Public booking v2: waitlist when no slot is left, and the client self-service link
 * (/book/[slug]/manage/[token]) to reschedule or cancel. API routes are mocked.
 */

const TOKEN = '6f1c2a4e-9d3b-4c7a-8e2f-1a2b3c4d5e6f';

const salonPayload = {
    salon: { id: 1, name: 'Adorable Braids', slug: 'adorable-braids', address: '123 Main St', city: 'Houston', phone: '+1 555 0100', currency: 'USD', timezone: 'America/Chicago' },
    settings: {
        allowOnlineBooking: true, bookingSlotDuration: 30, bookingAdvanceDays: 30,
        depositType: 'none', depositValue: 0, bookingTerms: [], cancellationHours: 24,
        openingHours: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'].map(day => ({ day, isOpen: true, openTime: '09:00', closeTime: '18:00' })),
    },
    categories: [{ id: 1, name: 'Knotless braids', displayOrder: 1 }],
    services: [{ id: 10, categoryId: 1, name: 'Knotless - Medium', price: 240, duration: 330, addonIds: [] }],
    addons: [],
    workers: [{ id: 4, name: 'Kevine', specialties: [] }],
};

const managedBooking = {
    bookingId: 77, status: 'Confirmed', date: '2030-05-20', time: '09:30', endTime: '15:00', duration: 330,
    clientFirstName: 'Marie', serviceNames: ['Knotless - Medium'], addonNames: ['Lower back'], workerName: 'Kevine', workerId: 4,
    totalPrice: 270, depositAmount: 67.5, depositStatus: 'paid', cancellationHours: 24, canCancel: true, canReschedule: true,
};

async function mockManage(page: Page) {
    await page.route(`**/api/public/salons/adorable-braids/manage/${TOKEN}`, route => route.fulfill({ json: { salon: salonPayload.salon, booking: managedBooking } }));
    await page.route('**/api/public/salons/adorable-braids/availability**', route => {
        const slots = ['09:00', '09:30', '10:00', '13:00'].map(time => ({ time, available: time !== '09:30', freeWorkerIds: [4] }));
        route.fulfill({ json: { date: new URL(route.request().url()).searchParams.get('date'), slots } });
    });
}

test.describe('Public waitlist', () => {
    test('a client joins the waitlist when the day has no free slot', async ({ page }) => {
        let posted: Record<string, unknown> | null = null;
        await page.route('**/api/public/salons/adorable-braids', route => route.fulfill({ json: salonPayload }));
        await page.route('**/api/public/salons/adorable-braids/availability**', route => {
            const slots = ['09:00', '09:30', '10:00'].map(time => ({ time, available: false, freeWorkerIds: [] }));
            route.fulfill({ json: { date: new URL(route.request().url()).searchParams.get('date'), slots } });
        });
        await page.route('**/api/public/salons/adorable-braids/waitlist', async route => {
            posted = route.request().postDataJSON() as Record<string, unknown>;
            await route.fulfill({ status: 201, json: { waitlistId: 5, clientId: 9, preferredDate: posted.preferredDate, duration: 330, totalPrice: 240, serviceNames: ['Knotless - Medium'], addonNames: [] } });
        });

        await page.goto('/book/adorable-braids');
        await page.getByRole('button', { name: /Knotless - Medium/ }).click();
        await page.getByTestId('next-button').click();
        await expect(page.getByTestId('step-stylist')).toBeVisible();
        await page.getByRole('button', { name: /Kevine/ }).click();
        await page.getByTestId('next-button').click();

        await expect(page.getByTestId('step-schedule')).toBeVisible();
        await expect(page.getByTestId('waitlist-panel')).toBeVisible();
        await expect(page.getByTestId('next-button')).toBeDisabled();

        await page.getByTestId('waitlist-join').click();
        await page.getByTestId('waitlist-first-name').fill('Marie');
        await page.getByTestId('waitlist-last-name').fill('Dubois');
        await expect(page.getByTestId('waitlist-submit')).toBeDisabled();
        await page.getByTestId('waitlist-phone').fill('+1 555 123 4567');
        await page.getByTestId('waitlist-email').fill('marie@example.com');
        await page.getByTestId('waitlist-submit').click();

        await expect(page.getByTestId('waitlist-done')).toBeVisible();
        expect(posted).not.toBeNull();
        expect(posted!.serviceIds).toEqual([10]);
        expect(posted!.workerId).toBe(4);
        expect((posted!.client as Record<string, string>).phone).toBe('+1 555 123 4567');
    });
});

test.describe('Client self-service link', () => {
    test('shows the appointment and lets the client move it to a free slot', async ({ page }) => {
        let rescheduled: Record<string, unknown> | null = null;
        await mockManage(page);
        await page.route(`**/api/public/salons/adorable-braids/manage/${TOKEN}/reschedule`, async route => {
            rescheduled = route.request().postDataJSON() as Record<string, unknown>;
            await route.fulfill({ json: { booking: { ...managedBooking, status: 'Rescheduled', date: rescheduled.date, time: rescheduled.time } } });
        });

        await page.goto(`/book/adorable-braids/manage/${TOKEN}`);
        await expect(page.getByTestId('manage-booking-page')).toBeVisible();
        await expect(page.getByTestId('manage-details')).toContainText('#77');
        await expect(page.getByTestId('manage-details')).toContainText('Knotless - Medium + Lower back');
        await expect(page.getByTestId('manage-details')).toContainText('Kevine');
        await expect(page.getByTestId('manage-date')).toContainText('2030-05-20');

        await page.getByTestId('reschedule-button').click();
        await expect(page.getByTestId('reschedule-panel')).toBeVisible();
        await page.getByTestId('reschedule-date').fill('2030-05-22');
        await expect(page.getByRole('button', { name: '09:30', exact: true })).toBeDisabled();
        await page.getByRole('button', { name: '13:00', exact: true }).click();
        await expect(page.getByTestId('confirm-reschedule')).toContainText('2030-05-22');
        await page.getByTestId('confirm-reschedule').click();

        await expect(page.getByTestId('manage-notice')).toBeVisible();
        await expect(page.getByTestId('manage-date')).toContainText('2030-05-22');
        await expect(page.getByTestId('manage-date')).toContainText('13:00');
        expect(rescheduled).toEqual(expect.objectContaining({ date: '2030-05-22', time: '13:00' }));
    });

    test('lets the client cancel and explains what happens to the deposit', async ({ page }) => {
        let cancelBody: Record<string, unknown> | null = null;
        await mockManage(page);
        await page.route(`**/api/public/salons/adorable-braids/manage/${TOKEN}/cancel`, async route => {
            cancelBody = route.request().postDataJSON() as Record<string, unknown>;
            await route.fulfill({ json: { booking: { ...managedBooking, status: 'Cancelled', canCancel: false, canReschedule: false, blockedReason: 'status' }, depositOutcome: 'refundable' } });
        });

        await page.goto(`/book/adorable-braids/manage/${TOKEN}`);
        await page.getByTestId('cancel-button').click();
        await expect(page.getByTestId('cancel-panel')).toBeVisible();
        await page.getByTestId('cancel-reason').fill('Travelling that week');
        await page.getByTestId('confirm-cancel').click();

        await expect(page.getByTestId('manage-notice')).toContainText(/67\.50/);
        await expect(page.getByTestId('manage-status')).toContainText(/Cancelled|Annulé|Cancelada/);
        await expect(page.getByTestId('reschedule-button')).toHaveCount(0);
        expect(cancelBody).toEqual(expect.objectContaining({ reason: 'Travelling that week' }));
    });

    test('blocks changes when the salon notice has passed', async ({ page }) => {
        await page.route(`**/api/public/salons/adorable-braids/manage/${TOKEN}`, route => route.fulfill({
            json: { salon: salonPayload.salon, booking: { ...managedBooking, canCancel: false, canReschedule: false, blockedReason: 'tooLate' } },
        }));
        await page.goto(`/book/adorable-braids/manage/${TOKEN}`);
        await expect(page.getByTestId('manage-blocked')).toBeVisible();
        await expect(page.getByTestId('reschedule-button')).toHaveCount(0);
    });

    test('shows a friendly message for an unknown link', async ({ page }) => {
        await page.route(`**/api/public/salons/adorable-braids/manage/${TOKEN}`, route => route.fulfill({ status: 404, json: { error: 'Appointment not found' } }));
        await page.goto(`/book/adorable-braids/manage/${TOKEN}`);
        await expect(page.getByTestId('manage-not-found')).toBeVisible();
    });
});
