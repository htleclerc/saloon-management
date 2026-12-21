import { test, expect, type Page } from '@playwright/test';

/**
 * Stylist planning: the manager week grid / day timeline and the stylist "my schedule" page.
 * Runs in demo-local mode (localStorage data, no Supabase): the demo seed has bookings today.
 */

const demoSession = (role: 'owner' | 'worker') => ({
    id: `demo_user_e2e_${role}`,
    name: `Demo ${role}`,
    email: `demo.${role}@workshop.demo`,
    role,
    tenantId: '1',
    tenants: [{ id: '1', name: 'Demo Salon', slug: 'demo-salon', logo: '', subscriptionPlan: 'pro', subscriptionStatus: 'active', currency: 'EUR', locale: 'fr-FR' }],
    isDemo: true,
    demoCreatedAt: new Date().toISOString(),
    workerId: role === 'worker' ? '1' : undefined,
    userCode: role === 'worker' ? 'WRK-001' : 'ADM-000',
    permissions: role === 'worker' ? { canAddIncome: true, canAddExpenses: false, canAddServices: true } : undefined,
});

async function loginAsDemo(page: Page, role: 'owner' | 'worker') {
    // The middleware lets demo sessions through on this cookie; the provider rehydrates the user from localStorage
    await page.context().addCookies([{ name: 'workshop-demo-active', value: 'true', url: 'http://localhost:3000' }]);
    await page.addInitScript((session) => {
        window.localStorage.setItem('saloon-data-mode', 'demo-local');
        window.localStorage.setItem('workshop-user', JSON.stringify(session));
    }, demoSession(role));
}

test.describe('Team schedules (manager)', () => {
    test('shows the week grid and the day timeline fed by real bookings', async ({ page }) => {
        await loginAsDemo(page, 'owner');
        await page.goto('/team/schedules');

        const grid = page.getByTestId('week-grid');
        await expect(grid).toBeVisible();
        await expect(page.getByTestId('week-row').first()).toBeVisible();
        expect(await page.getByTestId('week-row').count()).toBeGreaterThanOrEqual(2);

        // Today has seeded appointments (10:00 Marie Dubois with worker 1)
        const timeline = page.getByTestId('day-timeline');
        await expect(timeline).toBeVisible();
        expect(await page.getByTestId('timeline-column').count()).toBeGreaterThanOrEqual(2);
        const blocks = page.getByTestId('schedule-block');
        await expect(blocks.first()).toBeVisible();
        await expect(blocks.first()).toContainText('10:00');
        await expect(blocks.first()).toHaveAttribute('href', /\/appointments\/\d+/);

        // Navigating weeks updates the range
        const before = await page.getByTestId('week-range').textContent();
        await page.getByTestId('next-week').click();
        await expect(page.getByTestId('week-range')).not.toHaveText(before || '');
    });
});

test.describe('My schedule (stylist)', () => {
    test('a stylist sees their own week with their appointments', async ({ page }) => {
        await loginAsDemo(page, 'worker');
        await page.goto('/team/my-schedule');

        await expect(page.getByTestId('my-schedule-page')).toBeVisible();
        await expect(page.getByTestId('no-worker-record')).toHaveCount(0);
        await expect(page.getByTestId('my-day')).toHaveCount(7);
        const blocks = page.getByTestId('schedule-block');
        await expect(blocks.first()).toBeVisible();
        await expect(blocks.first()).toContainText('Marie Dubois');
    });
});

test.describe('Working hours and time off', () => {
    test('a manager saves a stylist week, records a time off and sees it on the grid', async ({ page }) => {
        await loginAsDemo(page, 'owner');
        await page.goto('/team/schedules');
        await expect(page.getByTestId('week-grid')).toBeVisible();

        // Working hours: a rest day for the first stylist, on a weekday without demo booking
        // (the seed books today and two days ago; a booked day shows the appointment, not the rest day)
        const keys = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
        const keyOf = (d: Date) => keys[(d.getDay() + 6) % 7];
        const busy = [keyOf(new Date()), keyOf(new Date(Date.now() - 2 * 24 * 60 * 60 * 1000))];
        const restDay = ['Tue', 'Wed', 'Thu', 'Fri', 'Mon'].find(k => !busy.includes(k))!;
        await page.getByTestId('open-hours').click();
        await expect(page.getByTestId('working-hours-modal')).toBeVisible();
        await page.getByTestId(`hours-active-${restDay}`).uncheck();
        await page.getByTestId('hours-save').click();
        await expect(page.getByTestId('working-hours-modal')).toHaveCount(0);
        const firstRow = page.getByTestId('week-row').first();
        await expect(firstRow.locator('td').nth(keys.indexOf(restDay) + 1)).toContainText(/off|repos|libre/i, { timeout: 15000 });

        // Time off for the second stylist on the selected day
        const selected = await page.locator('input[type="date"]').first().inputValue();
        await page.getByTestId('open-time-off').click();
        await expect(page.getByTestId('time-off-form')).toBeVisible();
        await page.getByTestId('time-off-worker').selectOption({ index: 1 });
        await page.getByTestId('time-off-start').fill(selected);
        await page.getByTestId('time-off-end').fill(selected);
        await page.getByTestId('time-off-reason').fill('Holiday');
        await page.getByTestId('time-off-submit').click();
        await expect(page.getByTestId('time-off-form')).toHaveCount(0);

        await expect(page.getByTestId('time-off-item')).toHaveCount(1);
        await expect(page.getByTestId('time-off-item').first()).toHaveAttribute('data-status', 'approved');
        await expect(page.getByTestId('cell-time-off')).toHaveCount(1);

        // Delete it again
        await page.getByTestId('time-off-delete').click();
        await page.getByRole('button', { name: /^(delete|supprimer|eliminar)$/i }).last().click();
        await expect(page.getByTestId('time-off-item')).toHaveCount(0);
    });

    test('a stylist requests days off and the manager approves them', async ({ page }) => {
        await loginAsDemo(page, 'worker');
        await page.goto('/team/my-schedule');
        await expect(page.getByTestId('my-schedule-page')).toBeVisible();

        await page.getByTestId('open-request').click();
        await page.getByTestId('time-off-start').fill('2027-03-01');
        await page.getByTestId('time-off-end').fill('2027-03-03');
        await page.getByTestId('time-off-reason').fill('Family trip');
        await page.getByTestId('time-off-submit').click();
        await expect(page.getByTestId('time-off-form')).toHaveCount(0);
        await expect(page.getByTestId('time-off-item').first()).toHaveAttribute('data-status', 'pending');

        // Same browser storage: the manager now sees and approves the request
        await loginAsDemo(page, 'owner');
        await page.goto('/team/schedules');
        const item = page.getByTestId('time-off-item').filter({ hasText: 'Family trip' });
        await expect(item).toHaveCount(1);
        await item.getByTestId('time-off-approve').click();
        await expect(item).toHaveAttribute('data-status', 'approved');
    });
});

