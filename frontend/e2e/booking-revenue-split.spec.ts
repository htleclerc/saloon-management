import { test, expect, type Page } from '@playwright/test';

/**
 * Revenue split of a shared booking (RG-B09): the manager sets each stylist's percentage
 * in the appointment details, and the income form starts from that split.
 * Runs in demo-local mode (localStorage data, no Supabase).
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

async function loginAsDemoOwner(page: Page) {
    await page.context().addCookies([{ name: 'workshop-demo-active', value: 'true', url: 'http://localhost:3000' }]);
    await page.addInitScript((session) => {
        window.localStorage.setItem('saloon-data-mode', 'demo-local');
        window.localStorage.setItem('workshop-user', JSON.stringify(session));
    }, demoOwner);
}

test.describe('Revenue split on a shared booking', () => {
    test('a manager sets the stylists shares and the income form reuses them', async ({ page }) => {
        await loginAsDemoOwner(page);
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.goto('/appointments');

        // Open the first appointment of the list
        const firstRow = page.locator('tbody tr').first();
        await expect(firstRow).toBeVisible();
        await firstRow.click();

        // A booking with one stylist has nothing to split: add an assistant who is free on that slot
        const split = page.getByTestId('revenue-split');
        const teamSelect = page.locator('select').filter({ has: page.locator('option', { hasText: /Choose a stylist/ }) });
        await expect(teamSelect).toBeVisible();
        const candidates = await teamSelect.locator('option').count();
        for (let index = 1; index < candidates && (await split.count()) === 0; index++) {
            await teamSelect.selectOption({ index: 1 });
            await page.getByRole('button', { name: 'Add a stylist' }).click();
            await page.waitForTimeout(400);
        }
        await expect(split).toBeVisible();

        // Default: equal shares
        const rows = split.locator('li');
        await expect(rows).toHaveCount(2);
        await expect(rows.nth(0)).toContainText('50%');
        await expect(rows.nth(1)).toContainText('50%');
        await expect(page.getByTestId('revenue-split-hint')).toContainText('Equal shares by default');

        // The manager enters 60 / 30: refused until the total is 100
        await page.getByTestId('revenue-split-edit').click();
        const inputs = split.locator('input[data-testid^="revenue-split-input-"]');
        await inputs.nth(0).fill('60');
        await inputs.nth(1).fill('30');
        await expect(page.getByTestId('revenue-split-total')).toContainText('90%');
        await expect(page.getByTestId('revenue-split-save')).toBeDisabled();
        await inputs.nth(1).fill('40');
        await expect(page.getByTestId('revenue-split-save')).toBeEnabled();
        await page.getByTestId('revenue-split-save').click();
        await expect(page.getByTestId('revenue-split-hint')).toContainText('Split set by the manager');
        await expect(rows.nth(0)).toContainText('60%');
        await expect(rows.nth(1)).toContainText('40%');

        // Pro rata of the hours worked: 6 h and 2 h give 75 / 25
        await page.getByTestId('revenue-split-edit').click();
        await page.getByTestId('revenue-split-by-hours').click();
        const hours = split.locator('input[data-testid^="revenue-split-hours-"]');
        await hours.nth(0).fill('6');
        await hours.nth(1).fill('2');
        await expect(inputs.nth(0)).toHaveValue('75');
        await expect(inputs.nth(1)).toHaveValue('25');
        await page.getByTestId('revenue-split-save').click();
        await expect(rows.nth(0)).toContainText('75%');
        await expect(rows.nth(1)).toContainText('25%');

        // The split is stored on the booking and survives a reload
        const stored = await page.evaluate(() => {
            const data = JSON.parse(window.localStorage.getItem('saloon-data') || '{}') as { bookings?: { id: number; workerShares?: { workerId: number; percentage: number }[] }[] };
            return (data.bookings || []).find(b => (b.workerShares || []).length === 2);
        });
        expect(stored?.workerShares?.map(s => s.percentage)).toEqual([75, 25]);

        // Recording the income of that booking starts from the same split
        await page.goto(`/income/add?bookingId=${stored!.id}`);
        await expect(page.getByTestId('income-share-pct-0')).toHaveValue('75');
        await expect(page.getByTestId('income-share-pct-1')).toHaveValue('25');
    });
});
