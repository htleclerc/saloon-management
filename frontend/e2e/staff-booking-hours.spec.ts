import { test, expect, type Page } from '@playwright/test';

/**
 * Staff booking page, date & time step: the proposed times follow the salon hours,
 * the stylist working hours and time off. Runs in demo-local mode; the demo seed has
 * booking 1 today at 10:00 with stylist 1 (Orphelia), and the salon is closed on Sunday.
 */

const demoOwner = {
    id: 'demo_user_e2e_owner',
    name: 'Demo owner',
    email: 'demo.owner@workshop.demo',
    role: 'owner',
    tenantId: '1',
    tenants: [{ id: '1', name: 'Demo Salon', slug: 'demo-salon', logo: '', subscriptionPlan: 'pro', subscriptionStatus: 'active', currency: 'EUR', locale: 'fr-FR' }],
    isDemo: true,
    demoCreatedAt: new Date().toISOString(),
    userCode: 'ADM-000',
};

const isoDate = (d: Date) => d.toISOString().split('T')[0];

/** Next date with the given weekday (0 = Sunday), at least `minDaysAhead` days from now */
const nextWeekday = (weekday: number, minDaysAhead: number) => {
    const d = new Date();
    d.setDate(d.getDate() + minDaysAhead);
    while (d.getDay() !== weekday) d.setDate(d.getDate() + 1);
    return isoDate(d);
};

async function loginAsDemoOwner(page: Page, timeOffDate: string) {
    await page.context().addCookies([{ name: 'workshop-demo-active', value: 'true', url: 'http://localhost:3000' }]);
    await page.addInitScript(({ session, timeOffDate }) => {
        window.localStorage.setItem('saloon-data-mode', 'demo-local');
        window.localStorage.setItem('workshop-user', JSON.stringify(session));
        // The local provider merges this with the demo seed: only the time off is added
        if (!window.localStorage.getItem('saloon-data')) {
            window.localStorage.setItem('saloon-data', JSON.stringify({
                timeOffs: [{
                    id: 1, salonId: 1, workerId: 1, startDate: timeOffDate, endDate: timeOffDate, status: 'approved', reason: 'Training',
                    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), createdBy: 'E2E', updatedBy: 'E2E',
                }],
            }));
        }
    }, { session: demoOwner, timeOffDate });
}

test.describe('Staff booking: stylist hours and time off', () => {
    test('the time step follows the salon hours, the stylist time off and closed days', async ({ page }) => {
        const trainingDay = nextWeekday(2, 2); // a Tuesday, not today
        const workingDay = nextWeekday(3, 2); // the Wednesday after it
        const sunday = nextWeekday(0, 2);
        await loginAsDemoOwner(page, trainingDay);

        // Edit the demo booking of Orphelia and jump to the date & time step
        await page.goto('/appointments/book?edit=1&step=4');
        const dateInput = page.locator('input[type="date"]');
        await expect(dateInput).toBeVisible();

        // Her hours follow the salon ones on a normal day
        await dateInput.fill(workingDay);
        await expect(page.getByTestId('stylist-hours')).toContainText(/works|travaille|trabaja/i);
        const nineOClock = page.getByRole('button', { name: '09:00', exact: true });
        await expect(nineOClock).toBeEnabled();
        await expect(page.getByRole('button', { name: '08:30', exact: true })).toHaveCount(0);
        await nineOClock.click();
        await expect(nineOClock).toHaveAttribute('aria-pressed', 'true');

        // On her training day nothing can be booked with her
        await dateInput.fill(trainingDay);
        await expect(page.getByTestId('stylist-hours')).toContainText(/Training/);
        await expect(page.getByTestId('no-slots')).toBeVisible();
        await expect(page.getByRole('button', { name: '09:00', exact: true })).toHaveCount(0);

        // The salon is closed on Sunday
        await dateInput.fill(sunday);
        await expect(page.getByTestId('salon-closed')).toBeVisible();
    });
});
