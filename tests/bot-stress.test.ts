import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Server } from 'socket.io';
import { decideBotAction } from '../server/bots';
import { RoomManager } from '../server/rooms';
import { HEROES } from '../shared/catalog';
import { isTurnEligible } from '../shared/rules';
import { ALL_UNIVERSES, type RoomSnapshot, type Universe } from '../shared/types';

let manager: RoomManager;
let views: Map<string, RoomSnapshot>;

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
  manager = new RoomManager(io, (universes) => {
    const allowed = new Set(universes);
    return HEROES.filter((h) => allowed.has(h.universe));
  });
});

afterEach(() => {
  manager.destroy();
  vi.useRealTimers();
});

describe('200 automated bot games stress test', () => {
  it('completes 200 games across 2/5/10 players, collections, and timer On/Off with no >10s stall', () => {
    const playerCounts = [2, 5, 10];
    const collectionOptions: Array<{ mode: 'mixed' | Universe; universes: Universe[] }> = [
      { mode: 'ben-10', universes: ['ben-10'] },
      { mode: 'pokemon', universes: ['pokemon'] },
      { mode: 'dragon-ball', universes: ['dragon-ball'] },
      { mode: 'naruto', universes: ['naruto'] },
      { mode: 'mixed', universes: ALL_UNIVERSES },
    ];

    for (let game = 0; game < 200; game++) {
      const count = playerCounts[game % playerCounts.length];
      const col = collectionOptions[game % collectionOptions.length];
      const turnTimerEnabled = game % 2 === 0;
      const slotsPerPlayer = count === 10 && col.mode !== 'mixed' ? 3 : 2;
      const hostSock = `host_${game}`;

      const created = manager.createRoom(hostSock, 'dk', {
        maxPlayers: count,
        slotsPerPlayer,
        skipsPerPlayer: 2,
        budgetPerPlayer: 50,
        turnTimerEnabled,
        decisionTimeSeconds: 20,
        collectionMode: col.mode,
        universes: col.universes,
      });
      if (!created.ok) throw Error(`Game ${game} create failed: ${created.error}`);
      const code = created.session.code;

      for (let b = 1; b < count; b++) {
        expect(manager.addBot(hostSock).ok).toBe(true);
      }
      expect(manager.startGame(hostSock).ok).toBe(true);

      let safetySteps = 0;
      while (safetySteps < 600) {
        safetySteps++;
        const state = views.get(hostSock) ?? views.get(code)!;
        if (state.phase === 'battle') break;

        if (state.phase === 'bidding' && state.auction) {
          // Invariant: open lot always has an eligible player with the turn
          expect(state.auction.currentTurnPlayerId).not.toBeNull();
          const turnP = state.players.find((p) => p.id === state.auction!.currentTurnPlayerId)!;
          expect(turnP).toBeDefined();
          expect(
            isTurnEligible(turnP, state.auction.highBidderId, state.settings.slotsPerPlayer)
          ).toBe(true);

          if (turnP.socketId === undefined && turnP.nickname === 'dk') {
            // Host human seat: act immediately via bot decision logic
            const decision = decideBotAction({
              bot: turnP,
              hero: state.auction.currentHero,
              currentBid: state.auction.currentBid,
              highBidderId: state.auction.highBidderId,
              slotsPerPlayer: state.settings.slotsPerPlayer,
              budgetPerPlayer: state.settings.budgetPerPlayer,
              isOpener: turnP.id === state.auction.openerId,
              openerActed: state.auction.openerActed,
            });
            if (decision.action === 'bid') {
              expect(manager.placeBid(hostSock, decision.amount).ok).toBe(true);
            } else if (decision.action === 'skip') {
              expect(manager.skipLot(hostSock).ok).toBe(true);
            } else {
              expect(manager.placeBid(hostSock, 1).ok).toBe(true);
            }
          } else {
            // Bot turn: advance up to 2s (well under 10s stall threshold) and verify progress
            const prevLot = state.auction.lotNumber;
            const prevBid = state.auction.currentBid;
            const prevTurn = state.auction.currentTurnPlayerId;
            const introWait = state.auction.introEndsAt ? 1500 : 0;
            vi.advanceTimersByTime(introWait + 1500);
            const after = views.get(hostSock) ?? views.get(code)!;
            const progressed =
              after.phase !== 'bidding' ||
              after.auction?.lotNumber !== prevLot ||
              after.auction?.currentBid !== prevBid ||
              after.auction?.currentTurnPlayerId !== prevTurn;
            expect(progressed).toBe(true);
          }
        } else if (state.phase === 'lot-resolved') {
          vi.advanceTimersByTime(1250);
        }
      }

      const finalState = views.get(code) ?? views.get(hostSock)!;
      expect(finalState.phase).toBe('battle');
    }
  }, 30_000);
});
