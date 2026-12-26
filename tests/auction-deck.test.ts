import { it, expect, vi } from 'vitest';
import type { Server } from 'socket.io';
import { HEROES } from '../shared/catalog';
import { ALL_UNIVERSES, type RoomSnapshot } from '../shared/types';
import { getHeroImage } from '../shared/image-manifest';
import { auctionDeck } from '../server/auction-deck';
import { RoomManager } from '../server/rooms';
import { SoloAuctions } from '../server/solo';

it('shuffles each collection and Mixed without omissions or duplicate IDs, even for a small pool', () => {
  for (const selection of [...ALL_UNIVERSES.map(u => [u]), ALL_UNIVERSES]) {
    const pool = HEROES.filter(h => selection.includes(h.universe));
    const previous = new Set(pool.slice(2).map(h => h.id));
    const deck = auctionDeck([...pool, pool[0]], previous);
    expect(deck).toHaveLength(pool.length);
    expect(new Set(deck.map(h => h.id))).toEqual(new Set(pool.map(h => h.id)));
    expect(new Set(deck.slice(0, 2))).toEqual(new Set(pool.slice(0, 2)));
  }
});

it('runs 100 complete Mixed games with varying orders and openers, including unsold lots and reconnects', () => {
  vi.useFakeTimers();
  let state!: RoomSnapshot;
  const io = { to: () => ({ emit: (event: string, value: RoomSnapshot) => {
    if (event === 'room:state') state = value;
  } }) } as unknown as Server;
  const manager = new RoomManager(io, selected => HEROES.filter(h => selected.includes(h.universe)));
  try {
    const host = manager.createRoom('host', 'Alice', {
      universes: ['marvel', 'naruto'], slotsPerPlayer: 2, skipsPerPlayer: 2,
    });
    if (!host.ok) throw Error(host.error);
    const guest = manager.joinRoom('guest', host.session.code, 'Bob');
    if (!guest.ok) throw Error(guest.error);
    const first = new Set<string>(), orders = new Set<string>();
    let previous = new Set<string>();
    let guestSocket = 'guest';
    for (let game = 0; game < 100; game++) {
      if (game) expect(manager.rematchRoom('host').ok).toBe(true);
      expect(manager.startGame('host').ok).toBe(true);
      const seen = new Set<string>();
      let preview: string | null = null;
      for (let lot = 1; lot <= 6; lot++) {
        const auction = state.auction!;
        expect(state.phase).toBe('bidding');
        expect(auction.lotNumber).toBe(lot);
        expect(state).not.toHaveProperty('deck');
        expect(state).not.toHaveProperty('shown');
        expect(auction).not.toHaveProperty('nextHeroPreview');
        const hero = auction.currentHero;
        expect(['marvel', 'naruto']).toContain(hero.universe);
        if (lot === 1) first.add(hero.id);
        else expect(getHeroImage(hero.id).card).toBe(preview);
        preview = auction.nextImageUrl;
        expect(previous.has(hero.id)).toBe(false);
        seen.add(hero.id);
        if (game === 0 && lot === 2) {
          manager.handleDisconnect(guestSocket);
          guestSocket = 'restored';
          const result = manager.rejoinRoom(guestSocket, host.session.code, guest.session.sessionToken);
          if (!result.ok) throw Error(result.error);
          expect(result.snapshot.auction).toEqual(state.auction);
          expect(result.snapshot).not.toHaveProperty('deck');
        }
        const socketForPlayer = (playerName: string | null) =>
          playerName === 'Alice' ? 'host' : guestSocket;
        if (lot <= 2) {
          while (state.phase === 'bidding' && state.auction?.currentTurnPlayerName) {
            expect(manager.skipLot(socketForPlayer(state.auction.currentTurnPlayerName)).ok).toBe(true);
          }
        } else {
          const openerSock = socketForPlayer(state.auction!.currentTurnPlayerName);
          expect(manager.placeBid(openerSock, 1).ok).toBe(true);
          if (state.phase === 'bidding' && state.auction?.currentTurnPlayerName) {
            expect(manager.skipLot(socketForPlayer(state.auction.currentTurnPlayerName)).ok).toBe(true);
          }
        }
        expect(state.auction?.lastResolution?.kind).toBe(lot <= 2 ? 'unsold' : 'sold');
        vi.advanceTimersByTime(1200);
      }
      expect(state.phase).toBe('battle');
      expect(seen.size).toBe(6);
      orders.add([...seen].join(','));
      previous = seen;
    }
    expect(first.size).toBeGreaterThan(1);
    expect(orders.size).toBeGreaterThan(1);
    console.log('100 games, distinct first lots:', first.size, 'distinct orders:', orders.size);
  } finally {
    manager.destroy();
    vi.useRealTimers();
  }
});

it('retries solo draws without advancing, protects order and starts Play Again with unseen cards', () => {
  const solo = new SoloAuctions(HEROES.slice(0, 5));
  const key = '1'.repeat(32);
  const first = solo.draw(key, 1, 1);
  expect(solo.draw(key, 1, 1)).toEqual(first);
  expect(solo.draw(key, 1, 3)).toHaveProperty('error');
  const shown = [first.hero, solo.draw(key, 1, 2).hero, solo.draw(key, 1, 3).hero];
  const second = Array.from({length: 5}, (_, i) => solo.draw(key, 2, i + 1).hero);
  expect(second.slice(0, 2).every(h => !shown.includes(h))).toBe(true);
  expect(new Set(second)).toEqual(new Set(HEROES.slice(0, 5)));
  expect(solo.draw(key, 2, 6).hero).toBeNull();
});
