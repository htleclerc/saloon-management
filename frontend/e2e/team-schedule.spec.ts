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
