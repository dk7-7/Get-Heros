import { test, expect, type Page } from '@playwright/test';

async function createRoom(page: Page, nickname: string, slots = 2, budget = 50): Promise<string> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Create room' }).click();
  const createForm = page.locator('form').first();
  await createForm.getByPlaceholder('Your name').fill(nickname);
  await createForm.locator('input[type="number"]').nth(1).fill(String(slots));
  await createForm.getByLabel('Budget per player').fill(String(budget));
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

async function placeExactBid(page: Page, amount: number) {
  const input = page.getByLabel('Bid amount');
  await input.fill(String(amount));
  await input.blur();
  await page.getByRole('button', { name: new RegExp(`^BID \\$${amount}$`) }).click();
}

test('refresh, close/reopen, stranger rejection, away status, host return, and tab takeover during bidding & battle', async ({
  browser,
}) => {
  const ctxHost = await browser.newContext();
  const ctxGuest = await browser.newContext();
  const ctxStranger = await browser.newContext();

  const host = await ctxHost.newPage();
  let guest = await ctxGuest.newPage();
  const stranger = await ctxStranger.newPage();

  try {
    const code = await createRoom(host, 'Alice', 2, 50);
    await joinRoom(guest, 'Bob', code);
    await host.getByRole('button', { name: /Start Auction/i }).click();

    await expect(host.getByLabel('Bidding Controls')).toBeVisible();
    await expect(guest.getByLabel('Bidding Controls')).toBeVisible();

    // Verify token was saved in localStorage
    const stored = await host.evaluate(() => localStorage.getItem('hero-drafts-mp-sessions-v1'));
    expect(stored).toContain(code);

    // Stranger with the room code is rejected
    await stranger.goto(`/room/${code}`);
    const joinForm = stranger.locator('form#join-room-form');
    await joinForm.getByPlaceholder('Your name').fill('Eve');
    await stranger.getByRole('button', { name: /Join Room/i }).click();
    await expect(stranger.getByText(/Game already started/i)).toBeVisible();

    // Stranger trying with host's nickname is also rejected
    await joinForm.getByPlaceholder('Your name').fill('Alice');
    await stranger.getByRole('button', { name: /Join Room/i }).click();
    await expect(stranger.getByText(/Game already started/i)).toBeVisible();

    // Lot 1: Alice bids $5, then refreshes (becomes Away)
    await placeExactBid(host, 5);
    await host.reload();

    // Guest sees "Away" in the player list for Alice while Alice is away
    await expect(guest.getByText('Away').first()).toBeVisible();

    // Alice sees "Rejoin game" after refresh
    await expect(host.getByRole('button', { name: 'Rejoin game' })).toBeVisible();
    await host.getByRole('button', { name: 'Rejoin game' }).click();
    await expect(host.getByLabel('Bidding Controls')).toBeVisible();

    // Returning host does not create a duplicate player (still 2 players)
    await expect(host.locator('aside button').filter({ hasText: 'Alice' })).toHaveCount(1);

    // Bob bids $6, Alice says No thanks -> Bob wins Lot 1
    await placeExactBid(guest, 6);
    await host.getByRole('button', { name: 'No thanks' }).click();
    await expect(guest.getByText(/SOLD!/i).first()).toBeVisible({ timeout: 2000 });
    await expect(guest.getByText(/SOLD!/i).first()).toBeHidden({ timeout: 4000 });

    // Close Bob's tab and reopen in a new tab in the same browser context
    await guest.close();
    await expect(host.getByText('Away').first()).toBeVisible();

    guest = await ctxGuest.newPage();
    await guest.goto('/');
    await expect(guest.getByRole('button', { name: 'Rejoin game' })).toBeVisible();
    await guest.getByRole('button', { name: 'Rejoin game' }).click();
    await expect(guest.getByLabel('Bidding Controls')).toBeVisible();

    // One active connection per seat: a second tab for Alice takes over the first tab
    const hostTab2 = await ctxHost.newPage();
    await hostTab2.goto(`/room/${code}`);
    await expect(hostTab2.getByRole('button', { name: 'Rejoin game' })).toBeVisible();
    await hostTab2.getByRole('button', { name: 'Rejoin game' }).click();
    await expect(hostTab2.getByLabel('Bidding Controls')).toBeVisible();
    await expect(host.getByText(/taken over by another tab/i)).toBeVisible();

    // Finish Lot 2 & Lot 3 to reach battle
    // Lot 2 (Bob opens): Bob skips, Alice (tab 2) bids $5 -> Alice wins Lot 2
    await guest.getByRole('button', { name: /^Skip \(/ }).click();
    await placeExactBid(hostTab2, 5);
    await expect(hostTab2.getByText(/SOLD!/i).first()).toBeHidden({ timeout: 4000 });

    // Lot 3 (Alice opens): Alice bids $5, Bob says No thanks -> Alice has 2/2 slots, Bob needs 1 more
    await placeExactBid(hostTab2, 5);
    await guest.getByRole('button', { name: 'No thanks' }).click();
    await expect(hostTab2.getByText(/SOLD!/i).first()).toBeHidden({ timeout: 4000 });

    // Lot 4 (Bob opens): Bob bids $1 -> closes immediately since Alice is full -> Battle!
    await placeExactBid(guest, 1);

    // Wait for battle/results phase
    await expect(hostTab2.getByText(/VS|Battle|Champion|Results/i).first()).toBeVisible({
      timeout: 10_000,
    });

    // Refresh during battle -> Rejoin game -> still in battle/results
    await hostTab2.reload();
    await expect(hostTab2.getByRole('button', { name: 'Rejoin game' })).toBeVisible();
    await hostTab2.getByRole('button', { name: 'Rejoin game' }).click();
    await expect(hostTab2.getByText(/VS|Battle|Champion|Results/i).first()).toBeVisible({
      timeout: 10_000,
    });
  } finally {
    await ctxHost.close();
    await ctxGuest.close();
    await ctxStranger.close();
  }
});

test('network loss during bidding recovers automatically', async ({ browser }) => {
  const ctxHost = await browser.newContext();
  const ctxGuest = await browser.newContext();
  const host = await ctxHost.newPage();
  const guest = await ctxGuest.newPage();

  try {
    const code = await createRoom(host, 'Alice', 2, 50);
    await joinRoom(guest, 'Bob', code);
    await host.getByRole('button', { name: /Start Auction/i }).click();
    await expect(guest.getByLabel('Bidding Controls')).toBeVisible();

    // Simulate network loss for Bob
    await ctxGuest.setOffline(true);
    await expect(host.getByText('Away').first()).toBeVisible({ timeout: 10_000 });

    // Restore network -> Bob auto-rejoins and can bid
    await ctxGuest.setOffline(false);
    await expect(host.getByText('Away')).toHaveCount(0, { timeout: 10_000 });
    await placeExactBid(host, 5);
    await placeExactBid(guest, 6);
    await expect(guest.getByText(/SOLD!/i).first()).toBeVisible({ timeout: 3000 });
  } finally {
    await ctxHost.close();
    await ctxGuest.close();
  }
});
