import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Server } from 'socket.io';
import { RoomManager } from '../server/rooms';
import { HEROES } from '../shared/catalog';
import type { RoomSnapshot } from '../shared/types';

let manager: RoomManager;
let views: Map<string, RoomSnapshot>;
const view = (socket = 'P1') => views.get(socket)!;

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
  manager = new RoomManager(io, () => HEROES);
});

afterEach(() => {
  manager.destroy();
  vi.useRealTimers();
});

function setupPlayers(
  count: number,
  skipsPerPlayer = 3,
  slotsPerPlayer = 2,
  budgetPerPlayer = 50,
  decisionTimeSeconds = 30,
  turnTimerEnabled = true
) {
  const host = manager.createRoom('P1', 'P1', {
    maxPlayers: count,
    slotsPerPlayer,
    skipsPerPlayer,
    budgetPerPlayer,
    decisionTimeSeconds,
    turnTimerEnabled,
  });
  if (!host.ok) throw Error(host.error);
  const sessions = new Map<string, string>();
  sessions.set('P1', host.session.sessionToken);
  for (let i = 2; i <= count; i++) {
    const name = `P${i}`;
    const res = manager.joinRoom(name, host.session.code, name);
    if (!res.ok) throw Error(res.error);
    sessions.set(name, res.session.sessionToken);
  }
  expect(manager.startGame('P1').ok).toBe(true);
  return { code: host.session.code, sessions };
}

describe('Turn-based round-robin auction', () => {
  it('handles 2 players: rejects out-of-turn requests, rotates opener, and never times out', () => {
    setupPlayers(2);
    expect(view().auction?.currentTurnPlayerName).toBe('P1');
    expect(view().auction?.nextTurnPlayerName).toBe('P2');

    // Out-of-turn bid/skip rejected
    expect(manager.placeBid('P2', 5)).toEqual({ ok: false, error: 'Wait for your turn.' });
    expect(manager.skipLot('P2')).toEqual({ ok: false, error: 'Wait for your turn.' });

    // Lot has no overall time limit: each turn gets a fresh 30s decision timer
    vi.advanceTimersByTime(25_000);
    expect(view().phase).toBe('bidding');
    expect(manager.placeBid('P1', 5).ok).toBe(true);
    expect(view().auction?.currentTurnPlayerName).toBe('P2');

    vi.advanceTimersByTime(25_000);
    expect(view().phase).toBe('bidding');
    expect(manager.placeBid('P2', 6).ok).toBe(true);
    expect(view().auction?.currentTurnPlayerName).toBe('P1');
    expect(manager.skipLot('P1').ok).toBe(true);
    expect(view().phase).toBe('lot-resolved');
    expect(view().auction?.lastResolution?.winnerName).toBe('P2');

    // Next lot opener rotates to P2
    vi.advanceTimersByTime(1200);
    expect(view().auction?.lotNumber).toBe(2);
    expect(view().auction?.openerName).toBe('P2');
    expect(view().auction?.currentTurnPlayerName).toBe('P2');
  });

  it('handles 10 players: round-robin turn order after passes and auto-skips', () => {
    setupPlayers(10, 3, 2, 50);
    expect(view().auction?.currentTurnPlayerName).toBe('P1');
    expect(view().auction?.nextTurnPlayerName).toBe('P2');

    // P1 skips (uses 1 skip), P2 bids $49 (maxBid is $49 for 2 slots / $50 budget)
    expect(manager.skipLot('P1').ok).toBe(true);
    expect(view().auction?.currentTurnPlayerName).toBe('P2');
    expect(view().auction?.nextTurnPlayerName).toBe('P3');

    // P3..P10 all have maxBid $49 <= $49, so they are auto-skipped and lot sells immediately to P2
    expect(manager.placeBid('P2', 49).ok).toBe(true);
    expect(view().phase).toBe('lot-resolved');
    expect(view().auction?.lastResolution?.winnerName).toBe('P2');
    expect(view().auction?.lastResolution?.price).toBe(49);

    // Lot 2: P2 opens; P1 is still eligible; P3..P10 pass in order
    vi.advanceTimersByTime(1200);
    expect(view().auction?.openerName).toBe('P2');
    expect(view().auction?.currentTurnPlayerName).toBe('P2');
    expect(manager.skipLot('P2').ok).toBe(true);
    expect(view().auction?.currentTurnPlayerName).toBe('P3');
    for (let i = 3; i <= 9; i++) {
      expect(manager.skipLot(`P${i}`).ok).toBe(true);
      expect(view().auction?.currentTurnPlayerName).toBe(`P${i + 1}`);
    }
    expect(manager.skipLot('P10').ok).toBe(true);
    expect(view().auction?.currentTurnPlayerName).toBe('P1');
    expect(manager.skipLot('P1').ok).toBe(true);
    expect(view().phase).toBe('lot-resolved');
    expect(view().auction?.lastResolution?.kind).toBe('unsold');
  });

  it('passes a disconnected player on their turn and lets them return on the next lot', () => {
    const { code, sessions } = setupPlayers(3);
    expect(manager.placeBid('P1', 5).ok).toBe(true);
    expect(view().auction?.currentTurnPlayerName).toBe('P2');

    // P2 disconnects on their turn -> passed for this lot, turn moves to P3
    manager.handleDisconnect('P2');
    expect(view().auction?.currentTurnPlayerName).toBe('P3');

    // P2 rejoins mid-lot -> still passed for Lot 1
    const rejoin = manager.rejoinRoom('P2_new', code, sessions.get('P2')!);
    expect(rejoin.ok).toBe(true);
    expect(manager.placeBid('P2_new', 6).ok).toBe(false);

    // P3 passes -> Lot 1 sells to P1; Lot 2 starts with P2 back in turn order
    expect(manager.skipLot('P3').ok).toBe(true);
    vi.advanceTimersByTime(1200);
    expect(view().auction?.lotNumber).toBe(2);
    expect(view().auction?.currentTurnPlayerName).toBe('P2');
    expect(manager.placeBid('P2_new', 3).ok).toBe(true);
  });

  it('supports 20s and 60s decision times and all three timeout cases', () => {
    // 20s setting: opening skip timeout, then post-bid No thanks timeout
    setupPlayers(3, 1, 2, 50, 20);
    expect(view().settings.decisionTimeSeconds).toBe(20);
    expect(view().auction?.turnDurationMs).toBe(20_000);

    // Case 1: Opening turn with skips left -> automatic Skip (uses 1 skip)
    vi.advanceTimersByTime(20_000);
    expect(view().players.find((p) => p.nickname === 'P1')?.skipsLeft).toBe(0);
    expect(view().auction?.currentTurnPlayerName).toBe('P2');

    // P2 bids $5 -> P3's turn with fresh 20s
    expect(manager.placeBid('P2', 5).ok).toBe(true);
    expect(view().auction?.currentTurnPlayerName).toBe('P3');

    // Case 2: After a bid exists -> automatic No thanks (free, skipsLeft stays 1)
    vi.advanceTimersByTime(20_000);
    expect(view().players.find((p) => p.nickname === 'P3')?.skipsLeft).toBeNull();
    expect(view('P3').players.find((p) => p.nickname === 'P3')?.skipsLeft).toBe(1);
    expect(view().phase).toBe('lot-resolved');
    expect(view().auction?.lastResolution?.winnerName).toBe('P2');

    // Advance to Lot 4 where P1 (0 skips left) is opener
    vi.advanceTimersByTime(1200); // Lot 2 (P2 opens)
    expect(manager.placeBid('P2', 1).ok).toBe(true);
    expect(manager.skipLot('P3').ok).toBe(true);
    expect(manager.skipLot('P1').ok).toBe(true);
    vi.advanceTimersByTime(1200); // Lot 3 (P3 opens and skips, P1 passes for free)
    expect(manager.skipLot('P3').ok).toBe(true);
    expect(manager.skipLot('P1').ok).toBe(true);
    vi.advanceTimersByTime(1200); // Lot 4 (P1 opens with 0 skips left)

    expect(view().auction?.openerName).toBe('P1');
    expect(view().auction?.currentTurnPlayerName).toBe('P1');
    expect(manager.skipLot('P1').ok).toBe(false);

    // Case 3: Opening turn with 0 skips -> automatically open at $1 (P2 is full, P3 active -> P3 gets turn)
    vi.advanceTimersByTime(20_000);
    expect(view().auction?.currentBid).toBe(1);
    expect(view().auction?.highBidderName).toBe('P1');
    expect(view().auction?.currentTurnPlayerName).toBe('P3');
  });

  it('supports 60s setting, acting at the last second, and disconnect/rejoin remaining time', () => {
    const { code, sessions } = setupPlayers(3, 3, 2, 50, 60);
    expect(view().settings.decisionTimeSeconds).toBe(60);
    expect(view().auction?.turnDurationMs).toBe(60_000);

    // Act at the last second (59,999ms into 60,000ms) -> succeeds and resets to 60s for P2
    vi.advanceTimersByTime(59_999);
    expect(manager.placeBid('P1', 5).ok).toBe(true);
    expect(view().auction?.currentTurnPlayerName).toBe('P2');
    expect(view().auction!.turnEndsAt! - Date.now()).toBe(60_000);

    // Advance 15s into P2's turn, then P2 disconnects -> P2 passed, P3 gets fresh 60s
    vi.advanceTimersByTime(15_000);
    manager.handleDisconnect('P2');
    expect(view().auction?.currentTurnPlayerName).toBe('P3');
    expect(view().auction!.turnEndsAt! - Date.now()).toBe(60_000);

    // Advance 10s into P3's turn, P2 rejoins -> sees 50s remaining for P3
    vi.advanceTimersByTime(10_000);
    const rejoin = manager.rejoinRoom('P2_new', code, sessions.get('P2')!);
    expect(rejoin.ok).toBe(true);
    if (!rejoin.ok) return;
    expect(rejoin.snapshot.auction!.turnEndsAt! - Date.now()).toBe(50_000);
    // hostPassTurn is rejected when turn timer is On
    vi.advanceTimersByTime(55_000);
    expect(manager.hostPassTurn('P1').ok).toBe(false);
  });

  it('runs no server timeout when turn timer is Off, supports 60s host pass, keeps settings on rematch, and rejoins with timer Off', () => {
    const { code, sessions } = setupPlayers(2, 1, 2, 50, 45, false);
    expect(view().settings.turnTimerEnabled).toBe(false);
    expect(view().settings.decisionTimeSeconds).toBe(45);
    expect(view().auction?.turnEndsAt).toBeNull();
    expect(view().auction?.turnDurationMs).toBe(0);

    // No server timeout runs even after 120s
    vi.advanceTimersByTime(120_000);
    expect(view().phase).toBe('bidding');
    expect(view().auction?.currentTurnPlayerName).toBe('P1');
    expect(view('P1').players.find((p) => p.nickname === 'P1')?.skipsLeft).toBe(1);

    // Host pass works after 60s (uses timeout rule: opening turn with 1 skip -> spends 1 skip)
    expect(manager.hostPassTurn('P1').ok).toBe(true);
    expect(view('P1').players.find((p) => p.nickname === 'P1')?.skipsLeft).toBe(0);
    expect(view().auction?.currentTurnPlayerName).toBe('P2');

    // P2 disconnects and rejoins while turn timer is Off -> turnEndsAt remains null
    manager.handleDisconnect('P2');
    // P1 is the only player left -> Lot 1 ends unsold, Lot 2 starts
    vi.advanceTimersByTime(1200);
    const rejoin = manager.rejoinRoom('P2_new', code, sessions.get('P2')!);
    expect(rejoin.ok).toBe(true);
    if (!rejoin.ok) return;
    expect(rejoin.snapshot.settings.turnTimerEnabled).toBe(false);
    expect(rejoin.snapshot.auction?.turnEndsAt).toBeNull();

    // Finish the 2-slot game to test rematch keeps settings
    for (let i = 0; i < 10 && view(code).phase !== 'battle'; i++) {
      if (view().phase === 'bidding') {
        const openerSock = view().auction?.currentTurnPlayerName === 'P1' ? 'P1' : 'P2_new';
        expect(manager.placeBid(openerSock, 1).ok).toBe(true);
        if (view().phase === 'bidding' && view().auction?.currentTurnPlayerName) {
          const nextSock = view().auction?.currentTurnPlayerName === 'P1' ? 'P1' : 'P2_new';
          expect(manager.skipLot(nextSock).ok).toBe(true);
        }
      }
      if (view().phase === 'lot-resolved') {
        vi.advanceTimersByTime(1200);
      }
    }

    expect(view(code).phase).toBe('battle');
    expect(manager.rematchRoom('P1').ok).toBe(true);
    expect(view(code).phase).toBe('lobby');
    expect(view(code).settings.turnTimerEnabled).toBe(false);
    expect(view(code).settings.decisionTimeSeconds).toBe(45);
  });

  it('gives the next eligible player the opening turn when the opener skips with no bids (Ben 10 dk + Nova lot 2)', () => {
    const host = manager.createRoom('dk', 'dk', {
      maxPlayers: 2,
      slotsPerPlayer: 2,
      skipsPerPlayer: 3,
      universes: ['ben-10'],
      collectionMode: 'ben-10',
    });
    if (!host.ok) throw Error(host.error);
    expect(manager.addBot('dk').ok).toBe(true); // Nova
    expect(manager.startGame('dk').ok).toBe(true);

    // Lot 1: dk opens and bids $5, Nova acts -> resolve Lot 1
    expect(manager.placeBid('dk', 5).ok).toBe(true);
    vi.advanceTimersByTime(1500);
    if (views.get('dk')!.phase === 'bidding') {
      const cur = views.get('dk')!.auction?.currentTurnPlayerName;
      if (cur === 'dk') manager.skipLot('dk');
    }
    vi.advanceTimersByTime(1200);
    expect(views.get('dk')!.auction?.lotNumber).toBe(2);

    // Lot 2: Nova is opener and bot acts; dk never gets stuck
    const lot2 = views.get('dk')!.auction!;
    expect(lot2.lotNumber).toBe(2);
    expect(lot2.currentTurnPlayerId).not.toBeNull();

    // Force Nova to skip (or let bot timer act; test deterministic opening skip)
    // Simulate Nova's opening skip by advancing bot timer or calling skip if Nova bids:
    // Use a 2-human room to deterministically test opener skip -> next player gets opening turn:
    const host2 = manager.createRoom('dk2', 'dk', {
      maxPlayers: 2,
      slotsPerPlayer: 2,
      skipsPerPlayer: 3,
      universes: ['ben-10'],
      collectionMode: 'ben-10',
    });
    if (!host2.ok) throw Error(host2.error);
    expect(manager.joinRoom('Nova2', host2.session.code, 'Nova').ok).toBe(true);
    expect(manager.startGame('dk2').ok).toBe(true);

    // Lot 1: dk wins
    expect(manager.placeBid('dk2', 5).ok).toBe(true);
    expect(manager.skipLot('Nova2').ok).toBe(true);
    vi.advanceTimersByTime(1200);

    // Lot 2: Nova2 is opener and skips with no bids
    expect(views.get('dk2')!.auction?.lotNumber).toBe(2);
    expect(views.get('dk2')!.auction?.openerName).toBe('Nova');
    expect(manager.skipLot('Nova2').ok).toBe(true);

    const afterSkip = views.get('dk2')!.auction!;
    expect(afterSkip.currentBid).toBe(0);
    expect(afterSkip.currentTurnPlayerName).toBe('dk');
    expect(afterSkip.openerName).toBe('Nova');
    expect(afterSkip.openerActed).toBe(true);
    // dk gets free No thanks (even with 0 bids)
    expect(manager.skipLot('dk2').ok).toBe(true);
    expect(views.get('dk2')!.players.find((p) => p.nickname === 'dk')?.skipsLeft).toBe(3);
  });

  it('only the opener loses a skip when opener skips and next 3 players pass; later timeout is free No thanks', () => {
    setupPlayers(4, 2, 2, 50, 20);
    // P1 (opener) skips -> loses 1 skip (2 -> 1)
    expect(manager.skipLot('P1').ok).toBe(true);
    expect(view('P1').players.find((p) => p.nickname === 'P1')?.skipsLeft).toBe(1);

    // P2 times out with no bids -> automatic No thanks (free, skipsLeft stays 2)
    vi.advanceTimersByTime(20_000);
    expect(view('P2').players.find((p) => p.nickname === 'P2')?.skipsLeft).toBe(2);
    expect(view().auction?.currentTurnPlayerName).toBe('P3');

    // P3 and P4 pass for free -> skipsLeft stays 2 for both; lot ends unsold
    expect(manager.skipLot('P3').ok).toBe(true);
    expect(manager.skipLot('P4').ok).toBe(true);
    expect(view('P3').players.find((p) => p.nickname === 'P3')?.skipsLeft).toBe(2);
    expect(view('P4').players.find((p) => p.nickname === 'P4')?.skipsLeft).toBe(2);
    expect(view().phase).toBe('lot-resolved');
    expect(view().auction?.lastResolution?.kind).toBe('unsold');
  });

  it('allows next player to bid from $1 after opener skips, and keeps later passes free', () => {
    setupPlayers(3, 2, 2, 50, 20);
    // P1 (opener) skips -> loses 1 skip (2 -> 1)
    expect(manager.skipLot('P1').ok).toBe(true);
    expect(view('P1').players.find((p) => p.nickname === 'P1')?.skipsLeft).toBe(1);

    // P2 bids $1 -> P3 says No thanks (free) -> P2 wins for $1
    expect(manager.placeBid('P2', 1).ok).toBe(true);
    expect(manager.skipLot('P3').ok).toBe(true);
    expect(view('P3').players.find((p) => p.nickname === 'P3')?.skipsLeft).toBe(2);
    expect(view().phase).toBe('lot-resolved');
    expect(view().auction?.lastResolution?.winnerName).toBe('P2');
    expect(view().auction?.lastResolution?.price).toBe(1);
  });
});
