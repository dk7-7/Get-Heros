import { test, expect } from '@playwright/test';

const OUT_DIR =
  'C:/Users/dilip/.gemini/antigravity/brain/9161486f-6b1c-4b5d-aff4-f9f1221787aa/scratch';

for (const intensity of ['crisp', 'max'] as const) {
  for (const vp of [
    { name: '1440', width: 1440, height: 900 },
    { name: '390', width: 390, height: 844 },
  ]) {
    test(`capture auction ${intensity} at ${vp.name}px`, async ({ browser }) => {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const page = await ctx.newPage();
      try {
        await page.goto(`/?intensity=${intensity}`);
        await page.getByRole('button', { name: 'Create room' }).click();
        const form = page.locator('form').first();
        await form.getByPlaceholder('Your name').fill('Nova');
        await form.getByRole('button', { name: /Create Room/i }).click();
        await expect(page.getByRole('button', { name: /Start Auction/i })).toBeVisible();
        await page.getByRole('button', { name: /Add Bot/i }).click();
        await page.getByRole('button', { name: /Start Auction/i }).click();
        await expect(page.getByLabel('Bidding Controls')).toBeVisible();

        // Place a bid so leading row tint, bid price, and bidder name are visible
        await page.getByRole('button', { name: /^BID \$1$/ }).click();
        await page.waitForTimeout(350);

        // Verify no vertical overflow at 1440x900
        if (vp.width === 1440) {
          const scrollH = await page.evaluate(() => document.documentElement.scrollHeight);
          expect(scrollH).toBeLessThanOrEqual(905);
        }

        await page.screenshot({
          path: `${OUT_DIR}/auction-${intensity}-${vp.name}.png`,
          fullPage: false,
        });
      } finally {
        await ctx.close();
      }
    });
  }
}
