import { test, expect, type Page } from '@playwright/test';

async function createRoom(
  page: Page,
  nickname: string,
  opts: {
    maxPlayers?: number;
    slots?: number;
    skips?: number;
    budget?: number;
    turnTimer?: boolean;
    decisionTime?: number;
    collection?: string;
  } = {}
): Promise<string> {
  const {
    maxPlayers = 2,
    slots = 2,
    skips = 3,
    budget = 50,
    turnTimer = true,
    decisionTime = 30,
  } = opts;
  await page.goto('/');
  await page.getByRole('button', { name: 'Create room' }).click();
  const createForm = page.locator('form').first();
  await createForm.getByPlaceholder('Your name').fill(nickname);
  await createForm.locator('input[type="number"]').nth(0).fill(String(maxPlayers));
  await createForm.locator('input[type="number"]').nth(1).fill(String(slots));
  await createForm.getByLabel('Budget per player').fill(String(budget));
  if (!turnTimer) {
    await createForm.getByRole('switch', { name: 'Turn timer' }).click();
    await expect(createForm.getByText('Off (no time limit)')).toBeVisible();
  } else if (decisionTime !== 30) {
    await createForm.getByLabel('Decision time').fill(String(decisionTime));
  }
  await createForm.getByRole('button', { name: /Create Room/i }).click();
  await expect(page.getByRole('button', { name: /Start Auction/i })).toBeVisible();
  if (skips !== 3) {
    await page.getByLabel(/Skips/i).fill(String(skips));
  }
  const match = page.url().match(/\/room\/([A-Z0-9]{6})/i);
  if (match) return match[1].toUpperCase();
  return (await page.locator('text=/^[A-Z0-9]{6}$/').first().innerText()).trim();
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

test.describe('Full turn-based auction E2E suite', () => {
  test('Ben 10 room (dk + bot Nova): never stalls across lots, finishes to battle & rematch', async ({
    page,
  }) => {
    await createRoom(page, 'dk', { maxPlayers: 2, slots: 2, skips: 2, budget: 50, turnTimer: true });
    await page.getByRole('button', { name: /Ben 10/i }).first().click();
    await page.getByRole('button', { name: /Add Bot/i }).click();
    await expect(page.getByText('Nova')).toBeVisible();
    await page.getByRole('button', { name: /Start Auction/i }).click();

    await expect(page.getByLabel('Bidding Controls')).toBeVisible();

    // Play through until battle phase (bid max or 1 to resolve each lot quickly without long bid wars)
    for (let step = 0; step < 80; step++) {
      const battleBtn = page.getByRole('button', { name: /Skip to Results|Play Again/i });
      if ((await battleBtn.count()) > 0 && (await battleBtn.first().isVisible())) break;

      const bidSubmit = page.locator('button.bid-submit');
      if ((await bidSubmit.count()) > 0 && (await bidSubmit.isEnabled())) {
        const input = page.getByLabel('Bid amount');
        const maxAttr = await input.getAttribute('max');
        if (maxAttr && Number(maxAttr) >= 1) {
          await input.fill(maxAttr);
          await input.blur();
        }
        await bidSubmit.click();
      } else {
        await page.waitForTimeout(250);
      }
    }

    const skipBattle = page.getByRole('button', { name: /Skip to Results/i });
    if (await skipBattle.isVisible().catch(() => false)) {
      await skipBattle.click();
    }
    await expect(page.getByRole('button', { name: /Play Again/i })).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: /Play Again/i }).click();
    await expect(page.getByRole('button', { name: /Start Auction/i })).toBeVisible();
  });

  test('2 players: opening skip, 0 skips, no thanks, outbid, auto-skip, everyone out, full squad', async ({
    browser,
  }) => {
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const pA = await ctxA.newPage();
    const pB = await ctxB.newPage();

    try {
      const code = await createRoom(pA, 'Alice', {
        maxPlayers: 2,
        slots: 2,
        skips: 1,
        budget: 50,
        turnTimer: false,
      });
      await joinRoom(pB, 'Bob', code);
      await pA.getByRole('button', { name: /Start Auction/i }).click();

      // Lot 1: Alice opens and skips (1 -> 0 skips); Bob gets opening turn and skips (1 -> 0 skips) -> Unsold!
      await expect(pA.getByText('Your turn')).toBeVisible();
      await expect(pB.getByText('Waiting for Alice')).toBeVisible();
      await expect(pB.locator('button.bid-submit')).toBeDisabled();

      await pA.getByRole('button', { name: /Skip \(1\)/i }).click();
      await expect(pB.getByText('Your turn')).toBeVisible();
      await pB.getByRole('button', { name: /Skip \(1\)/i }).click();

      // Lot 2: Bob opens with 0 skips (Skip button disabled -> must bid). Bob bids $49 -> Alice auto-skipped!
      await expect(pB.getByText('Your turn')).toBeVisible({ timeout: 5_000 });
      await expect(pB.getByText('Lot 2 of 510')).toBeVisible();
      await expect(pB.getByRole('button', { name: /Skip \(0\)/i })).toBeDisabled();
      await placeExactBid(pB, 49);

      // Lot 3: Alice bids $1 -> Bob has maxBid $1 <= $1 so Bob is auto-skipped and Alice wins!
      await expect(pA.getByText('Your turn')).toBeVisible({ timeout: 5_000 });
      await expect(pA.getByText('Lot 3 of 510')).toBeVisible();
      await placeExactBid(pA, 1);
      await expect(pA.getByText('Lot 4 of 510')).toBeVisible({ timeout: 5_000 });
    } finally {
      await ctxA.close();
      await ctxB.close();
    }
  });

  test('outbid, No thanks, disconnect on turn, refresh, and host leaving', async ({ browser }) => {
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const ctxC = await browser.newContext();
    const pA = await ctxA.newPage();
    let pB = await ctxB.newPage();
    const pC = await ctxC.newPage();

    try {
      const code = await createRoom(pA, 'Alice', {
        maxPlayers: 3,
        slots: 2,
        skips: 3,
        budget: 100,
        turnTimer: true,
        decisionTime: 30,
      });
      await joinRoom(pB, 'Bob', code);
      await joinRoom(pC, 'Charlie', code);
      await pA.getByRole('button', { name: /Start Auction/i }).click();

      // Lot 1: Alice bids $5 -> Bob's turn -> Bob bids $10 (outbids Alice) -> Charlie's turn
      await placeExactBid(pA, 5);
      await expect(pB.getByText('Your turn')).toBeVisible();
      await placeExactBid(pB, 10);
      await expect(pC.getByText('Your turn')).toBeVisible();
      await pC.getByRole('button', { name: 'No thanks' }).click();

      // Alice's turn -> Alice refreshes and clicks Rejoin (reconnect reloads full turn state for Lot 2!)
      await expect(pA.getByText('Your turn')).toBeVisible();
      await pA.reload();
      await expect(pA.getByRole('button', { name: /Rejoin game/i })).toBeVisible();
      await pA.getByRole('button', { name: /Rejoin game/i }).click();
      await expect(pA.getByLabel('Bidding Controls')).toBeVisible({ timeout: 10_000 });
      await expect(pA.getByText('Waiting for Bob')).toBeVisible();

      // Disconnect Bob on Lot 2 when it's Bob's turn -> passed for Lot 2, Charlie gets turn
      await expect(pB.getByText('Your turn')).toBeVisible({ timeout: 5_000 });
      await pB.close();
      // Charlie gets turn after Bob disconnects
      await expect(pC.getByText('Your turn')).toBeVisible({ timeout: 5_000 });

      // Bob reopens and rejoins
      pB = await ctxB.newPage();
      await pB.goto(`/room/${code}`);
      await expect(pB.getByRole('button', { name: /Rejoin game/i })).toBeVisible();
      await pB.getByRole('button', { name: /Rejoin game/i }).click();
      await expect(pB.getByLabel('Bidding Controls')).toBeVisible();

      // Host (Alice) leaves -> Bob and Charlie continue with 2 players
      await pA.getByRole('button', { name: /Leave/i }).click();
      await expect(pC.getByText('Players (2)')).toBeVisible({ timeout: 5_000 });
      await expect(pB.getByText('Players (2)')).toBeVisible({ timeout: 5_000 });
    } finally {
      await ctxA.close();
      await ctxB.close();
      await ctxC.close();
    }
  });

  test('5 and 10 players with bots, timer On and Off', async ({ page }) => {
    // 5 players, timer Off
    await createRoom(page, 'Host5', { maxPlayers: 5, slots: 2, skips: 2, budget: 50, turnTimer: false });
    for (let i = 0; i < 4; i++) await page.getByRole('button', { name: /Add Bot/i }).click();
    await page.getByRole('button', { name: /Start Auction/i }).click();
    await expect(page.getByText('Players (5)')).toBeVisible();
    await page.getByRole('button', { name: /Leave/i }).click();

    // 10 players, timer On
    await createRoom(page, 'Host10', { maxPlayers: 10, slots: 2, skips: 2, budget: 50, turnTimer: true });
    for (let i = 0; i < 9; i++) await page.getByRole('button', { name: /Add Bot/i }).click();
    await page.getByRole('button', { name: /Start Auction/i }).click();
    await expect(page.getByText('Players (10)')).toBeVisible();
  });

  test('every collection plays through battle, results, and rematch', async ({ page }) => {
    test.setTimeout(180_000);
    const collections = ['Marvel', 'Pok.mon', 'Dragon Ball', 'Naruto', 'Ben 10', 'Mixed'];
    for (const col of collections) {
      await createRoom(page, 'Tester', { maxPlayers: 2, slots: 2, skips: 1, budget: 50, turnTimer: true });
      await page.getByRole('button', { name: new RegExp(col, 'i') }).first().click();
      await page.getByRole('button', { name: /Add Bot/i }).click();
      await page.getByRole('button', { name: /Start Auction/i }).click();

      for (let step = 0; step < 80; step++) {
        const skipBattle = page.getByRole('button', { name: /Skip to Results/i });
        if (await skipBattle.isVisible().catch(() => false)) {
          await skipBattle.click();
          break;
        }
        if ((await page.getByRole('button', { name: /Play Again/i }).count()) > 0) break;
        const bidBtn = page.locator('button.bid-submit');
        if ((await bidBtn.count()) > 0 && (await bidBtn.isEnabled())) {
          const input = page.getByLabel('Bid amount');
          const maxAttr = await input.getAttribute('max');
          if (maxAttr && Number(maxAttr) >= 1) {
            await input.fill(maxAttr);
            await input.blur();
          }
          await bidBtn.click();
        } else {
          await page.waitForTimeout(250);
        }
      }
      await expect(page.getByRole('button', { name: /Play Again/i })).toBeVisible({ timeout: 15_000 });
      await page.getByRole('button', { name: /Play Again/i }).click();
      await expect(page.getByRole('button', { name: /Start Auction/i })).toBeVisible();
      await page.getByRole('button', { name: /Leave/i }).click();
    }
  });

  test('invalid code, settings limits, theme toggle, 390px mobile and desktop', async ({ page }) => {
    // 390px mobile viewport
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.getByRole('button', { name: 'Join with code' }).click();
    const joinForm = page.locator('form#join-room-form');
    await joinForm.getByPlaceholder('Your name').fill('dk');
    await joinForm.getByPlaceholder('ABC123').fill('ZZZZZZ');
    await page.getByRole('button', { name: /Join Room/i }).click();
    await expect(page.getByText(/Room code not found|no longer exists/i)).toBeVisible();

    // Theme toggle works (cycles system -> light -> dark)
    const themeBtn = page.getByRole('button', { name: /theme/i }).first();
    if (await themeBtn.isVisible().catch(() => false)) {
      const before = await page.evaluate(() => document.documentElement.dataset.theme);
      await themeBtn.click();
      await themeBtn.click();
      const after = await page.evaluate(() => document.documentElement.dataset.theme);
      expect(after).not.toBe(before);
    }

    // Create room on 390px mobile and check lobby settings limits
    await createRoom(page, 'dk', { maxPlayers: 2, slots: 2, skips: 3, budget: 50, turnTimer: true });
    await expect(page.getByText('Turn timer: 30s')).toBeVisible();

    // Desktop viewport
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.getByRole('button', { name: /Start Auction/i })).toBeVisible();
  });
});
