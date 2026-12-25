import { test, expect, type Page } from '@playwright/test';

async function createRoom(
  page: Page,
  nickname: string,
  opts: { slots?: number; budget?: number; skips?: number } = {}
): Promise<string> {
  const { slots = 10, budget = 500, skips = 10 } = opts;
  await page.goto('/');
  await page.getByRole('button', { name: 'Create room' }).click();
  const createForm = page.locator('form').first();
  await createForm.getByPlaceholder('Your name').fill(nickname);
  await createForm.locator('input[type="number"]').nth(1).fill(String(slots));
  await createForm.getByLabel('Budget per player').fill(String(budget));
  await createForm.getByRole('button', { name: /Create Room/i }).click();
  await expect(page.getByRole('button', { name: /Start Auction/i })).toBeVisible();
  // Set skips in lobby if needed
  const skipsInput = page.locator('input[type="number"]').first();
  if (await skipsInput.isVisible()) {
    // Keep default or adjust via lobby if exposed
  }
  void skips;
  const url = page.url();
  const match = url.match(/\/room\/([A-Z0-9]{6})/i);
  if (match) return match[1].toUpperCase();
  const codeEl = page.locator('text=/^[A-Z0-9]{6}$/').first();
  return (await codeEl.innerText()).trim();
}

async function joinRoom(page: Page, nickname: string, code: string) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Join with code' }).click();
  const joinForm = page.locator('form#join-room-form');
  await joinForm.getByPlaceholder('Your name').fill(nickname);
  await joinForm.getByPlaceholder('ABC123').fill(code);
  await page.getByRole('button', { name: /Join Room/i }).click();
  await expect(page.getByText(nickname)).toBeVisible();
}

async function bid(page: Page, amount: number) {
  const input = page.getByLabel('Bid amount');
  await input.fill(String(amount));
  await input.blur();
  await page.getByRole('button', { name: new RegExp(`^BID \\$${amount}$`) }).click();
}

async function assertCardVisibleOpaque(page: Page, lotNumber: number) {
  const lotLabel = `#${String(lotNumber).padStart(3, '0')}`;
  await expect(page.getByText(lotLabel)).toBeVisible({ timeout: 5000 });
  // Wait past any 420ms entrance animation + any stale 480ms sold timeout
  await page.waitForTimeout(550);
  const card = page.locator('main article').first();
  await expect(card).toBeVisible();
  const style = await card.evaluate((el) => {
    const cs = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return {
      opacity: cs.opacity,
      visibility: cs.visibility,
      transform: cs.transform,
      width: rect.width,
      height: rect.height,
      connected: el.isConnected,
    };
  });
  expect(style.connected).toBe(true);
  expect(style.visibility).toBe('visible');
  expect(Number(style.opacity)).toBe(1);
  expect(style.width).toBeGreaterThan(100);
  expect(style.height).toBeGreaterThan(100);
}

test('card remains visible with opacity 1 across 20 lots (sold, unsold, skipped, rapid bids)', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const ctx1 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p1 = await ctx1.newPage();
  const p2 = await ctx2.newPage();

  try {
    const code = await createRoom(p1, 'Alice', { slots: 10, budget: 500 });
    await joinRoom(p2, 'Bob', code);
    await p1.getByRole('button', { name: /Start Auction/i }).click();
    await expect(p1.getByLabel('Bidding Controls')).toBeVisible();

    for (let lot = 1; lot <= 20; lot++) {
      await assertCardVisibleOpaque(p1, lot);
      await assertCardVisibleOpaque(p2, lot);

      const p1IsOpener = await p1.getByRole('button', { name: /^Skip \(/ }).isVisible();
      const opener = p1IsOpener ? p1 : p2;
      const other = p1IsOpener ? p2 : p1;

      if (lot % 5 === 0) {
        // Unsold lot via opening skip + No thanks
        await opener.getByRole('button', { name: /^Skip \(/ }).click();
        await other.getByRole('button', { name: 'No thanks' }).click();
      } else if (lot % 3 === 0) {
        // Rapid bids
        await bid(opener, 1);
        await bid(other, 2);
        await bid(opener, 12);
        await other.getByRole('button', { name: 'No thanks' }).click();
      } else {
        // Normal sold lot
        await bid(opener, 5);
        await other.getByRole('button', { name: 'No thanks' }).click();
      }
    }
  } finally {
    await ctx1.close();
    await ctx2.close();
  }
});

test('card remains visible with reduced motion, Low Effects, and background tab during SOLD', async ({
  browser,
}) => {
  test.setTimeout(60_000);
  const ctx1 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p1 = await ctx1.newPage();
  const p2 = await ctx2.newPage();
  const bgTab = await ctx1.newPage();

  try {
    await p1.emulateMedia({ reducedMotion: 'reduce' });
    const code = await createRoom(p1, 'Alice', { slots: 4, budget: 100 });
    await joinRoom(p2, 'Bob', code);
    await p1.getByRole('button', { name: /Start Auction/i }).click();

    // Enable Low Effects in p2
    await p2.getByRole('button', { name: /Settings/i }).click();
    await p2.getByLabel('Low Effects').check();
    await p2.getByRole('button', { name: /Settings/i }).click();

    // Lot 1 sold -> switch p1 to background tab during fly-out, then switch back for Lot 2
    await assertCardVisibleOpaque(p1, 1);
    await assertCardVisibleOpaque(p2, 1);
    await bid(p1, 5);
    await p2.getByRole('button', { name: 'No thanks' }).click();
    await bgTab.bringToFront();
    await p1.waitForTimeout(1400);
    await p1.bringToFront();

    await assertCardVisibleOpaque(p1, 2);
    await assertCardVisibleOpaque(p2, 2);

    // Lot 2 sold -> Lot 3
    await bid(p2, 5);
    await p1.getByRole('button', { name: 'No thanks' }).click();
    await assertCardVisibleOpaque(p1, 3);
    await assertCardVisibleOpaque(p2, 3);
  } finally {
    await ctx1.close();
    await ctx2.close();
  }
});
