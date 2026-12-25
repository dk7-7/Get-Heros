import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { io as ioc, type Socket } from 'socket.io-client';
import type { AddressInfo } from 'node:net';
import { createAppServer } from '../server/index';
import type { RoomSnapshot, SessionInfo, SocketAck } from '../shared/types';

function emitAck<T = Record<string, unknown>>(
  socket: Socket,
  event: string,
  payload: unknown = {}
): Promise<SocketAck<T>> {
  return new Promise((resolve) => {
    socket.emit(event, payload, (res: SocketAck<T>) => resolve(res));
  });
}

function waitForState(
  socket: Socket,
  predicate: (s: RoomSnapshot) => boolean
): Promise<RoomSnapshot> {
  return new Promise((resolve) => {
    const handler = (s: RoomSnapshot) => {
      if (predicate(s)) {
        socket.off('room:state', handler);
        resolve(s);
      }
    };
    socket.on('room:state', handler);
  });
}

function waitForEvent<T = unknown>(socket: Socket, event: string): Promise<T> {
  return new Promise((resolve) => {
    socket.once(event, (data: T) => resolve(data));
  });
}

describe('Socket.IO rejoin integration', () => {
  let httpServer: ReturnType<typeof createAppServer>['httpServer'];
  let roomManager: ReturnType<typeof createAppServer>['roomManager'];
  let url: string;
  const sockets: Socket[] = [];

  async function connectClient(): Promise<Socket> {
    const s = ioc(url, { transports: ['websocket'], forceNew: true });
    sockets.push(s);
    if (!s.connected) {
      await waitForEvent(s, 'connect');
    }
    return s;
  }

  beforeEach(async () => {
    const app = createAppServer();
    httpServer = app.httpServer;
    roomManager = app.roomManager;
    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = httpServer.address() as AddressInfo;
    url = `http://127.0.0.1:${addr.port}`;
  });

  afterEach(async () => {
    for (const s of sockets) {
      s.disconnect();
    }
    sockets.length = 0;
    roomManager.destroy();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  });

  it('handles disconnect, away state, host transfer, rejoin, tab takeover, stranger rejection, and battle rejoin over Socket.IO', async () => {
    const alice = await connectClient();
    const bob = await connectClient();
    const stranger = await connectClient();

    const created = await emitAck<{ session: SessionInfo; snapshot: RoomSnapshot }>(
      alice,
      'room:create',
      { nickname: 'Alice', settings: { slotsPerPlayer: 2, budgetPerPlayer: 50, bidTimerSeconds: 20 } }
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const code = created.session.code;

    const joined = await emitAck<{ session: SessionInfo; snapshot: RoomSnapshot }>(
      bob,
      'room:join',
      { code, nickname: 'Bob' }
    );
    expect(joined.ok).toBe(true);
    if (!joined.ok) return;

    expect((await emitAck(alice, 'room:start')).ok).toBe(true);

    // Stranger with code is rejected
    const strangerRes = await emitAck(stranger, 'room:join', { code, nickname: 'Eve' });
    expect(strangerRes).toEqual({
      ok: false,
      error: 'Game already started.',
      code: 'ALREADY_STARTED',
    });

    // Alice (host) bids $5, then disconnects
    expect((await emitAck(alice, 'auction:bid', { amount: 5 })).ok).toBe(true);
    const awayStatePromise = waitForState(
      bob,
      (s) => s.players.some((p) => p.nickname === 'Alice' && !p.connected)
    );
    alice.disconnect();
    const awayState = await awayStatePromise;

    const aliceAway = awayState.players.find((p) => p.nickname === 'Alice')!;
    const bobNow = awayState.players.find((p) => p.nickname === 'Bob')!;
    expect(aliceAway.connected).toBe(false);
    expect(bobNow.isHost).toBe(true);

    // Alice reconnects in a new socket
    const alice2 = await connectClient();
    const canRejoin = await emitAck(alice2, 'room:can-rejoin', {
      code,
      sessionToken: created.session.sessionToken,
    });
    expect(canRejoin.ok).toBe(true);

    const rejoined = await emitAck<{ session: SessionInfo; snapshot: RoomSnapshot }>(
      alice2,
      'room:rejoin',
      { code, sessionToken: created.session.sessionToken }
    );
    expect(rejoined.ok).toBe(true);
    if (!rejoined.ok) return;
    expect(rejoined.snapshot.players).toHaveLength(2);
    expect(rejoined.snapshot.players.find((p) => p.nickname === 'Alice')?.connected).toBe(true);

    // Tab takeover: alice3 takes over alice2's seat
    const alice3 = await connectClient();
    const replacedPromise = waitForEvent<{ reason: string }>(alice2, 'room:session-replaced');
    const takeover = await emitAck<{ session: SessionInfo; snapshot: RoomSnapshot }>(
      alice3,
      'room:rejoin',
      { code, sessionToken: created.session.sessionToken }
    );
    expect(takeover.ok).toBe(true);
    const replaced = await replacedPromise;
    expect(replaced.reason).toMatch(/another tab/i);

    // Old tab alice2 can no longer bid
    const oldBid = await emitAck(alice2, 'auction:bid', { amount: 6 });
    expect(oldBid.ok).toBe(false);

    // Finish the auction to reach battle:
    // Bob skips Lot 1 -> Alice wins Lot 1 (1/2)
    expect((await emitAck(bob, 'auction:skip')).ok).toBe(true);
    await new Promise((r) => setTimeout(r, 1350));

    // Lot 2: Bob bids $5, Alice skips -> Bob wins Lot 2 (1/2)
    expect((await emitAck(bob, 'auction:bid', { amount: 5 })).ok).toBe(true);
    expect((await emitAck(alice3, 'auction:skip')).ok).toBe(true);
    await new Promise((r) => setTimeout(r, 1350));

    // Lot 3: Alice bids $5, Bob skips -> Alice wins Lot 3 (2/2, full!)
    expect((await emitAck(alice3, 'auction:bid', { amount: 5 })).ok).toBe(true);
    expect((await emitAck(bob, 'auction:skip')).ok).toBe(true);
    await new Promise((r) => setTimeout(r, 1350));

    // Lot 4: Bob bids $1 -> closes immediately -> Battle!
    const battlePromise = waitForEvent(alice3, 'game:battle-results');
    expect((await emitAck(bob, 'auction:bid', { amount: 1 })).ok).toBe(true);
    await battlePromise;

    // Alice disconnects and rejoins during battle
    alice3.disconnect();
    const alice4 = await connectClient();
    const battleRejoin = await emitAck<{ session: SessionInfo; snapshot: RoomSnapshot }>(
      alice4,
      'room:rejoin',
      { code, sessionToken: created.session.sessionToken }
    );
    expect(battleRejoin.ok).toBe(true);
    if (!battleRejoin.ok) return;
    expect(battleRejoin.snapshot.phase).toBe('battle');
    expect(battleRejoin.snapshot.battleResults).not.toBeNull();
  }, 15_000);
});
