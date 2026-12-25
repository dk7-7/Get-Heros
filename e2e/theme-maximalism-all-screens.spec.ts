import { test, expect, type Page } from '@playwright/test';

const OUT =
  'C:/Users/dilip/.gemini/antigravity/brain/9161486f-6b1c-4b5d-aff4-f9f1221787aa/scratch/themes';

async function setTheme(page: Page, theme: 'light' | 'dark') {
  await page.evaluate((t) => {
    localStorage.setItem('hero-drafts-theme-v1', t);
    document.documentElement.dataset.theme = t;
    document.documentElement.dataset.themeMode = t;
    document.documentElement.style.colorScheme = t;
  }, theme);
}

async function snap(page: Page, theme: string, vpName: string, name: string) {
  await page.waitForTimeout(150);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 2
  );
  expect(overflow, `Horizontal overflow on ${name} (${theme} ${vpName})`).toBe(false);
  await page.screenshot({ path: `${OUT}/${theme}-${vpName}-${name}.png`, fullPage: false });
}

for (const theme of ['light', 'dark'] as const) {
  for (const vp of [
    { name: '1440', width: 1440, height: 900 },
    { name: '390', width: 390, height: 844 },
  ]) {
    test(`all screens in ${theme} theme at ${vp.name}px`, async ({ browser }) => {
      test.setTimeout(90_000);
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const page = await ctx.newPage();

      try {
        await page.addInitScript((t) => {
          localStorage.setItem('hero-drafts-theme-v1', t);
        }, theme);

        // 1. Home
        await page.goto('/');
        await expect(page.getByText(/BID\. BUILD\./i)).toBeVisible();
        await snap(page, theme, vp.name, '01-home');

        // 2. Sign-in modal
        await page.getByRole('button', { name: /Set nickname/i }).click();
        await expect(page.getByRole('dialog')).toBeVisible();
        await snap(page, theme, vp.name, '02-signin');
        await page.getByRole('button', { name: 'Close' }).click();

        // 3. Info pages & Credits
        for (const [path, name] of [
          ['/how-to-play', '03-how-to-play'],
          ['/about', '04-about'],
          ['/privacy', '05-privacy'],
          ['/credits', '06-credits'],
          ['/solo', '07-solo'],
          ['/draft', '08-draft'],
          ['/duel', '09-duel'],
          ['/heroedle', '10-heroedle'],
          ['/packs', '11-packs'],
          ['/collection', '12-collection'],
        ] as const) {
          await page.goto(path);
          await snap(page, theme, vp.name, name);
        }

        // 4. Multiplayer Create/Join -> Lobby -> Auction (mid-auction theme toggle) -> Battle -> Results
        await page.goto('/rooms');
        await expect(page.getByRole('button', { name: /Create Room/i })).toBeVisible();
        await snap(page, theme, vp.name, '13-create-join');

        const form = page.locator('form').first();
        await form.getByPlaceholder('Your name').fill('Nova');
        await form.locator('input[type="number"]').nth(1).fill('2');
        await form.getByRole('button', { name: /Create Room/i }).click();
        await expect(page.getByRole('button', { name: /Start Auction/i })).toBeVisible();
        await page.getByRole('button', { name: /Add Bot/i }).click();
        await snap(page, theme, vp.name, '14-lobby');

        await page.getByRole('button', { name: /Start Auction/i }).click();
        await expect(page.getByLabel('Bidding Controls')).toBeVisible();
        await page.getByRole('button', { name: /^BID \$1$/ }).click();
        await page.waitForTimeout(250);
        await snap(page, theme, vp.name, '15-auction');

        // Settings popover
        await page.getByRole('button', { name: 'Auction settings' }).click();
        await snap(page, theme, vp.name, '16-auction-settings');
        await page.getByRole('button', { name: 'Auction settings' }).click();

        // Mid-auction theme switch does not reload or reset
        const beforeUrl = page.url();
        await page.getByRole('button', { name: /Theme:/i }).click();
        expect(page.url()).toBe(beforeUrl);
        await expect(page.getByLabel('Bidding Controls')).toBeVisible();
        await setTheme(page, theme);
      } finally {
        await ctx.close();
      }
    });
  }
}
