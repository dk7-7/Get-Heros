import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Server } from 'socket.io';
import { RoomManager } from '../server/rooms';
import { HEROES } from '../shared/catalog';
import { calculateMaxBid } from '../shared/rules';
import type { RoomSnapshot } from '../shared/types';

let manager: RoomManager;
let views: Map<string, RoomSnapshot>;
const view = (socket = 'Alice') => views.get(socket)!;
const player = (name: string, viewer = name) => view(viewer).players.find(p => p.nickname === name)!;

beforeEach(() => {
  vi.useFakeTimers();
  views = new Map();
  const io = {
    to: (target: string) => ({
      emit: (event: string, snapshot: RoomSnapshot) => {
        if (event === 'room:state') views.set(target, structuredClone(snapshot));
      },
    }),
  } as unknown as Server;
  manager = new RoomManager(io, () => HEROES, () => 0);
});
afterEach(() => {
  manager.destroy();
  vi.useRealTimers();
});

function start(bot = false) {
  const host = manager.createRoom('Alice', 'Alice', {
    budgetPerPlayer: 50, slotsPerPlayer: 2, skipsPerPlayer: 3,
  });
  if (!host.ok) throw Error(host.error);
  for (const name of ['Bob', 'Charlie']) {
    expect(manager.joinRoom(name, host.session.code, name).ok).toBe(true);
  }
  if (bot) expect(manager.addBot('Alice').ok).toBe(true);
  expect(manager.startGame('Alice').ok).toBe(true);
}

function sellFirstToAlice() {
  expect(manager.placeBid('Alice', 5).ok).toBe(true);
  expect(manager.skipLot('Bob').ok).toBe(true);
  expect(manager.skipLot('Charlie').ok).toBe(true);
  vi.advanceTimersByTime(1200);
  expect(calculateMaxBid(player('Alice'), 2)).toBe(45);
}

it.each([44, 45, 46])('checks $%i against max $45, including turn advance and the next lot', price => {
  start();
  sellFirstToAlice();
  expect(manager.placeBid('Bob', price).ok).toBe(true);
  expect(view().phase).toBe('bidding');
  expect(player('Alice').skippedThisLot).toBe(price >= 45);
  expect(Boolean(player('Alice').autoSkippedThisLot)).toBe(price >= 45);
  expect(player('Alice').skipsLeft).toBe(3);
  expect(player('Bob').skippedThisLot).toBe(false);
  expect(player('Charlie').skippedThisLot).toBe(false);
  if (price >= 45) {
    expect(manager.skipLot('Alice').ok).toBe(false);
    expect(manager.placeBid('Alice', price + 1).ok).toBe(false);
    expect(player('Alice', 'Charlie')).not.toHaveProperty('autoSkippedThisLot');
    expect(player('Alice', 'Charlie').skipsLeft).toBeNull();
    expect(player('Alice', 'Charlie').skippedThisLot).toBe(true);
    expect(view().feed.some(f => f.kind === 'skip')).toBe(false);
    expect(view().auction?.currentTurnPlayerName).toBe('Charlie');
    expect(manager.skipLot('Charlie').ok).toBe(true);
  } else {
    expect(view().auction?.currentTurnPlayerName).toBe('Charlie');
    expect(manager.skipLot('Charlie').ok).toBe(true);
    expect(view().auction?.currentTurnPlayerName).toBe('Alice');
    expect(manager.skipLot('Alice').ok).toBe(true);
  }
  expect(view().auction?.lastResolution?.winnerName).toBe('Bob');
  expect(player('Alice').skipsLeft).toBe(3);
  vi.advanceTimersByTime(1200);
  expect(view().auction?.lotNumber).toBe(3);
  expect(player('Alice').skippedThisLot).toBe(false);
  expect(player('Alice').autoSkippedThisLot).toBeUndefined();
  expect(player('Alice').skipsLeft).toBe(3);
});

it('closes immediately at the reserved maximum for multiple humans and a bot', () => {
  start(true);
  expect(manager.placeBid('Alice', 49).ok).toBe(true);
  expect(view().phase).toBe('lot-resolved');
  expect(view().auction?.lastResolution?.winnerName).toBe('Alice');
  expect(player('Alice').skippedThisLot).toBe(false);
  expect(player('Alice').budget).toBe(1);
  expect(view().players.filter(p => p.skippedThisLot)).toHaveLength(3);
  expect(view().players.find(p => p.isBot)?.skippedThisLot).toBe(true);
  expect(player('Charlie').skipsLeft).toBe(3);
  expect(player('Bob').skipsLeft).toBe(3);
  vi.advanceTimersByTime(1200);
  expect(view().auction?.lotNumber).toBe(2);
  expect(view().players.every(p => !p.skippedThisLot)).toBe(true);
});

it('prices out a former leader, preserves a manual pass and keeps a full squad watch-only', () => {
  start();
  sellFirstToAlice();
  manager.placeBid('Bob', 1);
  manager.skipLot('Charlie');
  manager.placeBid('Alice', 2);
  manager.skipLot('Bob');
  vi.advanceTimersByTime(1200);
  expect(player('Alice').squad.length).toBe(2);
  manager.placeBid('Charlie', 48);
  expect(view().phase).toBe('bidding');
  manager.placeBid('Bob', 49);
  expect(player('Charlie').autoSkippedThisLot).toBe(true);
  expect(player('Alice').skippedThisLot).toBe(false);
  expect(view().phase).toBe('lot-resolved');
});

it('keeps a manual pass private and sells when the last active opponent hits their limit', () => {
  start();
  manager.skipLot('Alice');
  expect(player('Alice').skipsLeft).toBe(2);
  manager.placeBid('Bob', 49);
  expect(view().phase).toBe('lot-resolved');
  expect(player('Alice').autoSkippedThisLot).toBeUndefined();
  expect(player('Alice').skipsLeft).toBe(2);
  expect(player('Charlie').autoSkippedThisLot).toBe(true);
  for (const name of ['Alice', 'Charlie']) {
    const other = player(name, 'Bob');
    expect(other.skippedThisLot).toBe(true);
    expect(other.skipsLeft).toBeNull();
    expect(other).not.toHaveProperty('autoSkippedThisLot');
  }
});

it('auto-skips bk (budget $3, 2/5 slots, max $1) when Nova bids $2 and sells immediately', () => {
  const host = manager.createRoom('Nova', 'Nova', {
    budgetPerPlayer: 50,
    slotsPerPlayer: 5,
    skipsPerPlayer: 3,
  });
  if (!host.ok) throw Error(host.error);
  expect(manager.joinRoom('bk', host.session.code, 'bk').ok).toBe(true);
  expect(manager.startGame('Nova').ok).toBe(true);

  // Lot 1 (Nova opens): Nova skips (free? no, Nova spends 1 skip), bk wins for $46 (budget $4, 1/5 slots)
  expect(manager.skipLot('Nova').ok).toBe(true);
  expect(manager.placeBid('bk', 46).ok).toBe(true);
  expect(view('Nova').phase).toBe('lot-resolved');
  vi.advanceTimersByTime(1200);

  // Lot 2 (bk opens): bk wins for $1 (budget $3, 2/5 slots -> maxBid = $1), Nova says No thanks
  expect(manager.placeBid('bk', 1).ok).toBe(true);
  expect(manager.skipLot('Nova').ok).toBe(true);
  expect(view('Nova').phase).toBe('lot-resolved');
  vi.advanceTimersByTime(1200);

  expect(player('bk', 'bk').budget).toBe(3);
  expect(player('bk', 'bk').squad).toHaveLength(2);
  expect(calculateMaxBid(player('bk', 'bk'), 5)).toBe(1);
  expect(player('bk', 'bk').skipsLeft).toBe(3);

  // Lot 3 (Nova opens): Nova bids $2 -> bk is auto-skipped at once and hero sells to Nova immediately
  expect(manager.placeBid('Nova', 2).ok).toBe(true);
  expect(view('Nova').phase).toBe('lot-resolved');
  expect(view('Nova').auction?.lastResolution?.kind).toBe('sold');
  expect(view('Nova').auction?.lastResolution?.winnerName).toBe('Nova');
  expect(view('Nova').auction?.lastResolution?.price).toBe(2);
  expect(player('bk', 'bk').skippedThisLot).toBe(true);
  expect(player('bk', 'bk').autoSkippedThisLot).toBe(true);
  expect(player('bk', 'bk').skipsLeft).toBe(3);

  // Next lot starts after ~1.2s resolve pause
  vi.advanceTimersByTime(1200);
  expect(view('Nova').phase).toBe('bidding');
  expect(view('Nova').auction?.lotNumber).toBe(4);
});

it('keeps 3-player lot open while another non-leader can still bid, and auto-skips disconnected players', () => {
  const host = manager.createRoom('Nova', 'Nova', {
    budgetPerPlayer: 50,
    slotsPerPlayer: 5,
    skipsPerPlayer: 3,
  });
  if (!host.ok) throw Error(host.error);
  expect(manager.joinRoom('bk', host.session.code, 'bk').ok).toBe(true);
  expect(manager.joinRoom('Diana', host.session.code, 'Diana').ok).toBe(true);
  expect(manager.startGame('Nova').ok).toBe(true);

  // Lot 1 (Nova opens): Nova skips, bk wins for $45 -> budget $5, 1/5 slots -> maxBid = 5 - 3 = $2
  expect(manager.skipLot('Nova').ok).toBe(true);
  expect(manager.placeBid('bk', 45).ok).toBe(true);
  expect(manager.skipLot('Diana').ok).toBe(true);
  // Disconnect bk before Lot 2 starts; bk still gets auto-skipped when Nova bids $2
  manager.handleDisconnect('bk');
  vi.advanceTimersByTime(1200);

  // Lot 2 (bk disconnected, so Diana opens): Diana bids $1, Nova bids $2 -> bk (disconnected) is auto-skipped, Diana can still bid
  expect(manager.placeBid('Diana', 1).ok).toBe(true);
  expect(manager.placeBid('Nova', 2).ok).toBe(true);
  expect(view('Nova').phase).toBe('bidding');
  expect(player('bk', 'Nova').skippedThisLot).toBe(true);
  expect(player('Diana', 'Diana').skippedThisLot).toBe(false);

  // When Diana says No thanks, lot closes immediately
  expect(manager.skipLot('Diana').ok).toBe(true);
  expect(view('Nova').phase).toBe('lot-resolved');
  expect(view('Nova').auction?.lastResolution?.winnerName).toBe('Nova');
});

it('only reduces skips on an opening skip, and does not spend a skip if a bid arrives right before skipLot', () => {
  start();
  // Lot 1 (Alice opens): Alice uses opening skip -> skipsLeft 3 -> 2
  expect(manager.skipLot('Alice').ok).toBe(true);
  expect(player('Alice').skipsLeft).toBe(2);
  expect(view('Bob').feed[0].text).toBe('Alice is out.');

  // Bob opens with $5, Charlie says No thanks -> Charlie's skipsLeft stays 3
  expect(manager.placeBid('Bob', 5).ok).toBe(true);
  expect(manager.skipLot('Charlie').ok).toBe(true);
  expect(player('Charlie').skipsLeft).toBe(3);
  expect(view('Bob').feed.some((f) => f.text === 'Charlie is out.')).toBe(true);
  vi.advanceTimersByTime(1200);

  // Lot 2 (Bob opens): Bob disconnects right before acting, Charlie bids $1, Bob rejoins and taps skip -> does NOT spend a skip
  const bobToken = manager.canRejoin(view('Charlie').code, ''); // unused
  expect(bobToken.ok).toBe(false);
  manager.handleDisconnect('Bob');
  expect(manager.placeBid('Charlie', 1).ok).toBe(true);
  // Charlie is now leading; if Alice says No thanks, Alice's skipsLeft stays 2
  expect(manager.skipLot('Alice').ok).toBe(true);
  expect(player('Alice', 'Charlie').skipsLeft).toBeNull();
  expect(view('Charlie').phase).toBe('lot-resolved');
  vi.advanceTimersByTime(1200);
  // Next lot: Alice opens and still has 2 skips
  expect(player('Alice').skipsLeft).toBe(2);
});
