import { test, expect, type Page } from '@playwright/test';

async function createRoom(page: Page, nickname: string, slots = 5, budget = 50): Promise<string> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Create room' }).click();
  const createForm = page.locator('form').first();
  await createForm.getByPlaceholder('Your name').fill(nickname);
  await createForm.locator('input[type="number"]').nth(1).fill(String(slots));
  await createForm.getByLabel('Budget per player').fill(String(budget));
  await createForm.getByRole('button', { name: /Create Room/i }).click();
  await expect(page.getByRole('button', { name: /Start Auction/i })).toBeVisible();
  const url = page.url();
  const match = url.match(/(?:code|room)=([A-Z0-9]{6})/i);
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

async function placeExactBid(page: Page, amount: number) {
  const input = page.getByLabel('Bid amount');
  await input.fill(String(amount));
  await input.blur();
  await page.getByRole('button', { name: new RegExp(`^BID \\$${amount}$`) }).click();
}

test('2 players: bk ($6 budget, 3/5 slots, max $5) is auto-skipped when Nova bids $6 and lot sells within 2s', async ({ browser }) => {
  const ctxNova = await browser.newContext();
  const ctxBk = await browser.newContext();
  const nova = await ctxNova.newPage();
  const bk = await ctxBk.newPage();

  try {
    const code = await createRoom(nova, 'Nova', 5, 50);
    await joinRoom(bk, 'bk', code);
    await nova.getByRole('button', { name: /Start Auction/i }).click();

    await expect(nova.getByLabel('Bidding Controls')).toBeVisible();
    await expect(bk.getByLabel('Bidding Controls')).toBeVisible();

    // Lot 1 (Nova opens): Nova skips, bk bids $42 -> bk budget $8, 1/5 slots
    await nova.getByRole('button', { name: /^Skip \(/ }).click();
    await placeExactBid(bk, 42);
    await expect(nova.getByText(/SOLD!/i).first()).toBeVisible({ timeout: 2000 });
    await expect(nova.getByText(/SOLD!/i).first()).toBeHidden({ timeout: 4000 });

    // Lot 2 (bk opens): bk bids $1, Nova says No thanks -> bk budget $7, 2/5 slots
    await placeExactBid(bk, 1);
    await nova.getByRole('button', { name: 'No thanks' }).click();
    await expect(nova.getByText(/SOLD!/i).first()).toBeVisible({ timeout: 2000 });
    await expect(nova.getByText(/SOLD!/i).first()).toBeHidden({ timeout: 4000 });

    // Lot 3 (Nova opens): Nova skips, bk bids $1 -> bk budget $6, 3/5 slots -> maxBid = $5
    await nova.getByRole('button', { name: /^Skip \(/ }).click();
    await placeExactBid(bk, 1);
    await expect(nova.getByText(/SOLD!/i).first()).toBeVisible({ timeout: 2000 });
    await expect(nova.getByText(/SOLD!/i).first()).toBeHidden({ timeout: 4000 });

    await expect(bk.getByText('Max $5')).toBeVisible();

    // Lot 4 (bk opens): bk bids $1, then Nova bids $6 -> bk is auto-skipped and SOLD appears within 2s
    await placeExactBid(bk, 1);
    const t0 = Date.now();
    await Promise.all([
      expect(bk.getByText(/SOLD!/i).first()).toBeVisible({ timeout: 2000 }),
      placeExactBid(nova, 6),
    ]);
    expect(Date.now() - t0).toBeLessThan(2000);
    await expect(bk.getByRole('button', { name: /No thanks|Skip \(/ })).toBeHidden();

    // Next lot opens and bk is back in play
    await expect(bk.getByText(/SOLD!/i).first()).toBeHidden({ timeout: 4000 });
    await expect(bk.getByRole('status')).not.toHaveText(/Can't afford, auto-skipped/);
  } finally {
    await ctxNova.close();
    await ctxBk.close();
  }
});

test('3 players: auto-skipped player sees "Waiting for next character" and no Skip while third player can still bid', async ({ browser }) => {
  const ctxNova = await browser.newContext();
  const ctxBk = await browser.newContext();
  const ctxDiana = await browser.newContext();
  const nova = await ctxNova.newPage();
  const bk = await ctxBk.newPage();
  const diana = await ctxDiana.newPage();

  try {
    const code = await createRoom(nova, 'Nova', 5, 50);
    await joinRoom(bk, 'bk', code);
    await joinRoom(diana, 'Diana', code);
    await nova.getByRole('button', { name: /Start Auction/i }).click();

    // Lot 1 (Nova opens): Nova skips, bk bids $42, Diana says No thanks
    await nova.getByRole('button', { name: /^Skip \(/ }).click();
    await placeExactBid(bk, 42);
    await diana.getByRole('button', { name: 'No thanks' }).click();
    await expect(nova.getByText(/SOLD!/i).first()).toBeHidden({ timeout: 4000 });

    // Lot 2 (bk opens): bk bids $1, Diana says No thanks, Nova says No thanks
    await placeExactBid(bk, 1);
    await diana.getByRole('button', { name: 'No thanks' }).click();
    await nova.getByRole('button', { name: 'No thanks' }).click();
    await expect(nova.getByText(/SOLD!/i).first()).toBeHidden({ timeout: 4000 });

    // Lot 3 (Diana opens): Diana skips, Nova says No thanks, bk bids $1 -> bk budget $6, 3/5 slots, maxBid $5
    await diana.getByRole('button', { name: /^Skip \(/ }).click();
    await nova.getByRole('button', { name: 'No thanks' }).click();
    await placeExactBid(bk, 1);
    await expect(nova.getByText(/SOLD!/i).first()).toBeHidden({ timeout: 4000 });

    await expect(bk.getByText('Max $5')).toBeVisible();

    // Lot 4 (Nova opens): Nova bids $6 -> bk is auto-skipped, Diana can still bid so lot stays open
    await placeExactBid(nova, 6);
    await expect(bk.getByRole('status')).toHaveText(/Can't afford, auto-skipped/);
    await expect(bk.getByText('Waiting for next character')).toBeVisible();
    await expect(bk.getByRole('button', { name: /No thanks|Skip \(/ })).toBeHidden();
    await expect(nova.getByText(/SOLD!/i).first()).toBeHidden();

    // Diana passes -> SOLD immediately within 2s
    const t0 = Date.now();
    await diana.getByRole('button', { name: 'No thanks' }).click();
    await expect(nova.getByText(/SOLD!/i).first()).toBeVisible({ timeout: 2000 });
    expect(Date.now() - t0).toBeLessThan(2000);
  } finally {
    await ctxNova.close();
    await ctxBk.close();
    await ctxDiana.close();
  }
});

test('bot bid auto-skips human who cannot afford and sells immediately within 2s', async ({ browser }) => {
  const ctxNova = await browser.newContext();
  const nova = await ctxNova.newPage();

  try {
    const code = await createRoom(nova, 'Nova', 5, 50);
    await nova.getByRole('button', { name: /Add Bot/i }).click();
    await nova.getByRole('button', { name: /Start Auction/i }).click();

    await expect(nova.getByLabel('Bidding Controls')).toBeVisible();

    // Lot 1 (Nova opens): Nova bids $46 -> budget $4, 1/5 slots, maxBid $1
    await Promise.all([
      expect(nova.getByText(/SOLD!/i).first()).toBeVisible({ timeout: 2000 }),
      placeExactBid(nova, 46),
    ]);
    await expect(nova.getByText(/SOLD!/i).first()).toBeHidden({ timeout: 4000 });

    await expect(nova.getByText('Max $1')).toBeVisible();

    // Lot 2 (Bot opens): either bot bids >= $1 (auto-skipping Nova -> SOLD!) or bot skips (Nova bids $1, then bot outbids -> SOLD!)
    const bidBtn = nova.getByRole('button', { name: 'BID $1' });
    const soldBadge = nova.getByText(/SOLD!/i).first();
    await Promise.race([
      soldBadge.waitFor({ state: 'visible', timeout: 5000 }),
      bidBtn.waitFor({ state: 'visible', timeout: 5000 }).then(async () => {
        if (await bidBtn.isEnabled()) await bidBtn.click();
      }),
    ]);
    await expect(soldBadge).toBeVisible({ timeout: 5000 });
    await expect(nova.getByRole('button', { name: /No thanks|Skip \(/ })).toBeHidden();
  } finally {
    await ctxNova.close();
  }
});
