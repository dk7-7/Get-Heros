import { test, expect, type Page } from '@playwright/test';

async function createRoom(page: Page, nickname: string): Promise<string> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Create room' }).click();
  const createForm = page.locator('form').first();
  await createForm.getByPlaceholder('Your name').fill(nickname);
  await createForm.getByRole('button', { name: /Create Room/i }).click();
  await expect(page.getByRole('button', { name: /Start Auction/i })).toBeVisible();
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

for (const vp of [
  { name: '1440px', width: 1440, height: 900 },
  { name: '390px', width: 390, height: 844 },
]) {
  test(`rapid bids, stakes tags, outbid, and SOLD animation at ${vp.name}`, async ({ browser }) => {
    const ctx1 = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      recordVideo: { dir: `test-results/videos/${vp.name}`, size: { width: vp.width, height: vp.height } },
    });
    const ctx2 = await browser.newContext();
    const ctx3 = await browser.newContext();
    const p1 = await ctx1.newPage();
    const p2 = await ctx2.newPage();
    const p3 = await ctx3.newPage();

    try {
      const code = await createRoom(p1, 'Alice');
      await joinRoom(p2, 'Bob', code);
      await joinRoom(p3, 'Charlie', code);
      await p1.getByRole('button', { name: /Start Auction/i }).click();

      await expect(p1.getByLabel('Bidding Controls')).toBeVisible();

      // Rapid bids: +$1, +$1, +$10
      await bid(p1, 1);
      await bid(p2, 2);
      await expect(p1.getByText('Outbid').first()).toBeVisible();
      await bid(p3, 12);
      await expect(p1.getByText('$12').first()).toBeVisible();

      // Both others say No thanks -> SOLD stamp appears
      await p1.getByRole('button', { name: 'No thanks' }).click();
      await p2.getByRole('button', { name: 'No thanks' }).click();
      await expect(p1.getByText(/SOLD · \$12/i)).toBeVisible({ timeout: 2000 });

      // Next lot flips in
      await expect(p1.getByText('#002')).toBeVisible({ timeout: 4000 });
    } finally {
      await ctx1.close();
      await ctx2.close();
      await ctx3.close();
    }
  });
}
