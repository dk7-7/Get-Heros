import { auctionDeck } from './auction-deck';
import type { Hero } from '../shared/types';
import { IDLE_ROOM_TTL_MS } from '../shared/rules';

interface Session {
  game: number;
  deck: Hero[];
  shown: Set<string>;
  current: Hero | null;
  updated: number;
}

// A retry after a lost acknowledgement returns the same lot, even on a new socket.
export class SoloAuctions {
  private sessions = new Map<string, Session>();
  constructor(private pool: Hero[]) {}

  draw(key: string, game: number, lot: number) {
    if (typeof key !== 'string' || !/^[a-f0-9]{32}$/.test(key)
      || !Number.isSafeInteger(game) || game < 1 || !Number.isSafeInteger(lot) || lot < 1) {
      return { error: 'Invalid auction request.' };
    }
    let session = this.sessions.get(key);
    if (lot === 1 && game === (session?.game ?? 0) + 1) {
      session = {
        game, deck: auctionDeck(this.pool, session?.shown ?? new Set()),
        shown: new Set(), current: null, updated: Date.now(),
      };
      this.sessions.set(key, session);
    }
    if (!session || session.game !== game) return { error: 'Auction expired. Start a new game.' };
    if (lot === session.shown.size + 1) {
      session.current = session.deck.shift() ?? null;
      if (session.current) session.shown.add(session.current.id);
    } else if (lot !== session.shown.size) {
      return { error: 'Lot out of sequence.' };
    }
    session.updated = Date.now();
    return { lotNumber: lot, hero: session.current };
  }

  cleanup() {
    for (const [id, session] of this.sessions) {
      if (Date.now() - session.updated > IDLE_ROOM_TTL_MS) this.sessions.delete(id);
    }
  }
}
