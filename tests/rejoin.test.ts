import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Server } from 'socket.io';
import { RoomManager } from '../server/rooms';
import { HEROES } from '../shared/catalog';
import { ALL_HUMANS_AWAY_TTL_MS } from '../shared/rules';
import type { RoomSnapshot } from '../shared/types';

let manager: RoomManager;
let views: Map<string, RoomSnapshot>;
let events: Array<{ target: string; event: string; payload: unknown }>;
let leftRooms: Array<{ socketId: string; room: string }>;

const view = (socket = 'Alice') => views.get(socket)!;
const player = (name: string, viewer = name) =>
  view(viewer).players.find((p) => p.nickname === name)!;

beforeEach(() => {
  vi.useFakeTimers();
  views = new Map();
  events = [];
  leftRooms = [];

  const io = {
    to: (target: string) => ({
      emit: (event: string, payload: unknown) => {
        events.push({ target, event, payload });
        if (event === 'room:state') {
          views.set(target, structuredClone(payload as RoomSnapshot));
        }
      },
    }),
    sockets: {
      sockets: {
        get: (socketId: string) => ({
          leave: (room: string) => {
            leftRooms.push({ socketId, room });
          },
        }),
      },
    },
  } as unknown as Server;

  manager = new RoomManager(io, () => HEROES, () => 0);
});

afterEach(() => {
  manager.destroy();
  vi.useRealTimers();
});

describe('Room rejoin & away behavior', () => {
  it('rejects strangers and matching nicknames without token once game has started', () => {
    const host = manager.createRoom('Alice', 'Alice', {
      budgetPerPlayer: 100,
      slotsPerPlayer: 2,
      skipsPerPlayer: 3,
    });
    if (!host.ok) throw Error(host.error);
    const bob = manager.joinRoom('Bob', host.session.code, 'Bob');
    if (!bob.ok) throw Error(bob.error);
    expect(manager.startGame('Alice').ok).toBe(true);

    // Stranger with code
    const stranger = manager.joinRoom('Eve', host.session.code, 'Eve');
    expect(stranger).toEqual({
      ok: false,
      error: 'Game already started.',
      code: 'ALREADY_STARTED',
    });

    // Matching nickname + code via joinRoom (no token)
    const impersonator = manager.joinRoom('Bob2', host.session.code, 'Bob');
    expect(impersonator).toEqual({
      ok: false,
      error: 'Game already started.',
      code: 'ALREADY_STARTED',
    });

    // Wrong token via rejoinRoom
    const badToken = manager.rejoinRoom('Bob2', host.session.code, 'wrong-token');
    expect(badToken).toEqual({
      ok: false,
      error: 'Session expired or invalid.',
      code: 'INVALID_SESSION',
    });
  });

  it('allows rejoin after >60s, preserves budget/squad/skips, and hides other secrets', () => {
    const host = manager.createRoom('Alice', 'Alice', {
      budgetPerPlayer: 100,
      slotsPerPlayer: 2,
      skipsPerPlayer: 3,
    });
    if (!host.ok) throw Error(host.error);
    const bob = manager.joinRoom('Bob', host.session.code, 'Bob');
    if (!bob.ok) throw Error(bob.error);
    const charlie = manager.joinRoom('Charlie', host.session.code, 'Charlie');
    if (!charlie.ok) throw Error(charlie.error);
    expect(manager.startGame('Alice').ok).toBe(true);

    // Bob wins Lot 1 for $10
    expect(manager.skipLot('Alice').ok).toBe(true);
    expect(manager.placeBid('Bob', 10).ok).toBe(true);
    expect(manager.skipLot('Charlie').ok).toBe(true);
    vi.advanceTimersByTime(1200);

    // Bob disconnects and stays away for 3 minutes (180s > old 60s limit)
    manager.handleDisconnect('Bob');
    expect(player('Bob', 'Alice').connected).toBe(false);

    // Charlie and Alice finish Lot 2 without waiting for Bob and without using Bob's skips
    expect(manager.placeBid('Charlie', 5).ok).toBe(true);
    expect(manager.skipLot('Alice').ok).toBe(true);
    expect(view('Alice').phase).toBe('lot-resolved');
    vi.advanceTimersByTime(1200);

    vi.advanceTimersByTime(180_000);
    // Rejoin succeeds after 3 minutes
    const rejoined = manager.rejoinRoom('BobNew', host.session.code, bob.session.sessionToken);
    expect(rejoined.ok).toBe(true);
    if (!rejoined.ok) return;

    const me = rejoined.snapshot.players.find((p) => p.id === bob.session.playerId)!;
    expect(me.connected).toBe(true);
    expect(me.budget).toBe(90);
    expect(me.squad).toHaveLength(1);
    expect(me.skipsLeft).toBe(3);

    // Hidden data not leaked
    expect(rejoined.snapshot).not.toHaveProperty('deck');
    const alicePub = rejoined.snapshot.players.find((p) => p.nickname === 'Alice')!;
    const charliePub = rejoined.snapshot.players.find((p) => p.nickname === 'Charlie')!;
    expect(alicePub.skipsLeft).toBeNull();
    expect(charliePub.squad[0].hero.dailyPower).toBe(0);
  });

  it('lets an away leader win the lot they led, and passes host when host leaves', () => {
    const host = manager.createRoom('Alice', 'Alice', {
      budgetPerPlayer: 100,
      slotsPerPlayer: 2,
      skipsPerPlayer: 3,
    });
    if (!host.ok) throw Error(host.error);
    const bob = manager.joinRoom('Bob', host.session.code, 'Bob');
    if (!bob.ok) throw Error(bob.error);
    expect(manager.startGame('Alice').ok).toBe(true);

    // Alice (host) bids $15, then disconnects
    expect(manager.placeBid('Alice', 15).ok).toBe(true);
    manager.handleDisconnect('Alice');

    // Host passed to Bob
    expect(player('Bob', 'Bob').isHost).toBe(true);
    expect(player('Alice', 'Bob').isHost).toBe(false);
    expect(player('Alice', 'Bob').connected).toBe(false);

    // Bob skips -> Alice wins the lot even while away!
    expect(manager.skipLot('Bob').ok).toBe(true);
    expect(view('Bob').phase).toBe('lot-resolved');
    expect(view('Bob').auction?.lastResolution?.winnerId).toBe(host.session.playerId);
    expect(player('Alice', 'Bob').budget).toBe(85);
    expect(player('Alice', 'Bob').squad).toHaveLength(1);

    // Returning host doesn't create a duplicate player
    const rejoined = manager.rejoinRoom('AliceNew', host.session.code, host.session.sessionToken);
    expect(rejoined.ok).toBe(true);
    if (!rejoined.ok) return;
    expect(rejoined.snapshot.players).toHaveLength(2);
    expect(rejoined.snapshot.players.filter((p) => p.nickname === 'Alice')).toHaveLength(1);
  });

  it('passes a disconnected player for the current lot and lets them return on the next lot', () => {
    const host = manager.createRoom('Alice', 'Alice', {
      budgetPerPlayer: 100,
      slotsPerPlayer: 2,
      skipsPerPlayer: 3,
    });
    if (!host.ok) throw Error(host.error);
    const bob = manager.joinRoom('Bob', host.session.code, 'Bob');
    if (!bob.ok) throw Error(bob.error);
    expect(manager.joinRoom('Charlie', host.session.code, 'Charlie').ok).toBe(true);
    expect(manager.startGame('Alice').ok).toBe(true);

    expect(manager.placeBid('Alice', 5).ok).toBe(true);
    expect(view('Alice').auction!.currentTurnPlayerName).toBe('Bob');

    // Bob disconnects during his turn -> passed for this lot, turn advances to Charlie
    manager.handleDisconnect('Bob');
    expect(view('Alice').auction!.currentTurnPlayerName).toBe('Charlie');

    const rejoined = manager.rejoinRoom('BobNew', host.session.code, bob.session.sessionToken);
    expect(rejoined.ok).toBe(true);
    if (!rejoined.ok) return;

    // Bob is still passed for this lot
    expect(manager.placeBid('BobNew', 6).ok).toBe(false);
    // Charlie passes -> Lot 1 sells to Alice, then Bob returns on Lot 2
    expect(manager.skipLot('Charlie').ok).toBe(true);
    expect(view('Alice').phase).toBe('lot-resolved');
    vi.advanceTimersByTime(1200);
    expect(view('Alice').auction!.lotNumber).toBe(2);
    expect(view('Alice').auction!.currentTurnPlayerName).toBe('Bob');
    expect(manager.placeBid('BobNew', 6).ok).toBe(true);
  });

  it('enforces one active connection per seat when a new tab takes over', () => {
    const host = manager.createRoom('Alice', 'Alice', {
      budgetPerPlayer: 100,
      slotsPerPlayer: 2,
    });
    if (!host.ok) throw Error(host.error);
    expect(manager.joinRoom('Bob', host.session.code, 'Bob').ok).toBe(true);
    expect(manager.startGame('Alice').ok).toBe(true);

    // New tab rejoins as Alice
    const takeover = manager.rejoinRoom('AliceTab2', host.session.code, host.session.sessionToken);
    expect(takeover.ok).toBe(true);

    expect(
      events.some((e) => e.target === 'Alice' && e.event === 'room:session-replaced')
    ).toBe(true);
    expect(leftRooms).toContainEqual({ socketId: 'Alice', room: host.session.code });

    // Old tab can no longer bid; new tab can
    expect(manager.placeBid('Alice', 5).ok).toBe(false);
    expect(manager.placeBid('AliceTab2', 5).ok).toBe(true);
  });

  it('pauses when all human players leave, resumes on return, and deletes room after 10 minutes', () => {
    const host = manager.createRoom('Alice', 'Alice', {
      budgetPerPlayer: 100,
      slotsPerPlayer: 2,
    });
    if (!host.ok) throw Error(host.error);
    expect(manager.addBot('Alice').ok).toBe(true);
    expect(manager.startGame('Alice').ok).toBe(true);

    vi.advanceTimersByTime(4000);
    manager.handleDisconnect('Alice');

    // Advance 5 minutes while all humans are away: game is paused, NOT expired, NOT deleted
    vi.advanceTimersByTime(5 * 60_000);
    const check = manager.canRejoin(host.session.code, host.session.sessionToken);
    expect(check.ok).toBe(true);

    // Alice rejoins at 5 minutes -> game resumes
    const rejoined = manager.rejoinRoom('Alice2', host.session.code, host.session.sessionToken);
    expect(rejoined.ok).toBe(true);
    if (!rejoined.ok) return;
    expect(rejoined.snapshot.isPaused).toBe(false);
    expect(rejoined.snapshot.phase).toBe('bidding');

    // Now Alice leaves again and stays away for 10 minutes -> room is deleted
    manager.handleDisconnect('Alice2');
    vi.advanceTimersByTime(ALL_HUMANS_AWAY_TTL_MS);
    const after10m = manager.rejoinRoom('Alice3', host.session.code, host.session.sessionToken);
    expect(after10m).toEqual({
      ok: false,
      error: 'Room no longer exists.',
      code: 'INVALID_CODE',
    });
  });
});
