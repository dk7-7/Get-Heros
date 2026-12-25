import { test, expect } from '@playwright/test';

const VIEWPORTS = [
  { name: '1840x885', width: 1840, height: 885, desktop: true },
  { name: '1440x900', width: 1440, height: 900, desktop: true },
  { name: '1366x768', width: 1366, height: 768, desktop: true },
  { name: '390x844', width: 390, height: 844, desktop: false },
  { name: '360x740', width: 360, height: 740, desktop: false },
  { name: '412x915', width: 412, height: 915, desktop: false },
];

for (const vp of VIEWPORTS) {
  test(`auction top bar & viewport fit at ${vp.name}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const page = await ctx.newPage();
    try {
      await page.goto('/');
      await page.getByRole('button', { name: 'Create room' }).click();
      const form = page.locator('form').first();
      await form.getByPlaceholder('Your name').fill('Nova');
      await form.getByRole('button', { name: /Create Room/i }).click();
      await expect(page.getByRole('button', { name: /Start Auction/i })).toBeVisible();
      await page.getByRole('button', { name: /Add Bot/i }).click();
      await page.getByRole('button', { name: /Start Auction/i }).click();
      await expect(page.getByLabel('Bidding Controls')).toBeVisible();
      await expect(page.locator('header')).toHaveCount(1);

      // Top bar: CARDS LEFT badge with count and Lot 1 of N
      const auctionHeader = page.locator('header').filter({
        has: page.locator('[aria-label^="Cards left:"]'),
      });
      const cardsLeftBadge = auctionHeader.locator('[aria-label^="Cards left:"]');
      await expect(cardsLeftBadge).toBeVisible();
      const aria = await cardsLeftBadge.getAttribute('aria-label');
      const initialLeft = Number(aria?.replace('Cards left: ', ''));
      expect(initialLeft).toBeGreaterThan(0);

      await expect(page.getByText(`Lot 1 of ${initialLeft + 1}`)).toBeVisible();

      // Top bar should not wrap
      const headerBox = await auctionHeader.boundingBox();
      expect(headerBox).not.toBeNull();
      expect(headerBox!.height).toBeLessThanOrEqual(60);

      // No horizontal overflow at any viewport
      const horizOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(horizOverflow).toBe(false);

      if (vp.desktop) {
        // Zero vertical page scroll on desktop
        const scrollH = await page.evaluate(() => document.documentElement.scrollHeight);
        expect(scrollH).toBeLessThanOrEqual(vp.height);

        // Your Squad, BID, and Skip/No thanks must be fully within viewport height
        const squadBox = await page.getByLabel('Your Squad').boundingBox();
        const bidBtnBox = await page.locator('button.bid-submit').boundingBox();
        const passBtnBox = await page.locator('button.bid-pass').boundingBox();

        expect(squadBox).not.toBeNull();
        expect(bidBtnBox).not.toBeNull();
        expect(passBtnBox).not.toBeNull();
        expect(squadBox!.y + squadBox!.height).toBeLessThanOrEqual(vp.height);
        expect(bidBtnBox!.y + bidBtnBox!.height).toBeLessThanOrEqual(vp.height);
        expect(passBtnBox!.y + passBtnBox!.height).toBeLessThanOrEqual(vp.height);
      } else {
        // Mobile: 1. Top bar -> 2. Player strip -> 3. Card -> 4. Stats (<110px) -> 5. Bid panel -> 6. Your Squad
        const playersBox = await page.getByLabel('Players').first().boundingBox();
        const cardBox = await page.locator('main article').first().boundingBox();
        const statsBox = await page.getByLabel('Character stats').boundingBox();
        const bidBox = await page.getByLabel('Bidding Controls').boundingBox();
        const squadBox = await page.getByLabel('Your Squad').boundingBox();
        const bidBtnBox = await page.locator('button.bid-submit').boundingBox();
        const passBtnBox = await page.locator('button.bid-pass').boundingBox();

        expect(playersBox).not.toBeNull();
        expect(cardBox).not.toBeNull();
        expect(statsBox).not.toBeNull();
        expect(bidBox).not.toBeNull();
        expect(squadBox).not.toBeNull();
        expect(bidBtnBox).not.toBeNull();
        expect(passBtnBox).not.toBeNull();

        expect(headerBox!.y).toBeLessThan(playersBox!.y);
        expect(playersBox!.y).toBeLessThan(cardBox!.y);
        expect(cardBox!.y).toBeLessThan(statsBox!.y);
        expect(statsBox!.y).toBeLessThan(bidBox!.y);
        expect(bidBox!.y).toBeLessThan(squadBox!.y);

        expect(statsBox!.height).toBeLessThan(110);
        expect(bidBox!.y + bidBox!.height).toBeLessThanOrEqual(vp.height);
        expect(bidBtnBox!.y + bidBtnBox!.height).toBeLessThanOrEqual(vp.height);
        expect(passBtnBox!.y + passBtnBox!.height).toBeLessThanOrEqual(vp.height);
      }

      // Reload & rejoin: CARDS LEFT stays accurate
      if (vp.name === '1440x900') {
        await page.reload();
        await expect(page.getByRole('button', { name: /Rejoin game/i })).toBeVisible({
          timeout: 5000,
        });
        await page.getByRole('button', { name: /Rejoin game/i }).click();
        await expect(page.getByLabel('Bidding Controls')).toBeVisible();
      await expect(page.locator('header')).toHaveCount(1);
        await expect(auctionHeader.locator('[aria-label^="Cards left:"]')).toHaveAttribute(
          'aria-label',
          `Cards left: ${initialLeft}`
        );
      }
    } finally {
      await ctx.close();
    }
  });
}
