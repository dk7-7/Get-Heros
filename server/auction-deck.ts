import { randomInt } from 'node:crypto';
import type { Hero } from '../shared/types';

// Shuffle the entire selected pool once, including Mixed. Stable partitioning
// preserves a uniformly random order inside both priority groups.
export function auctionDeck<T extends Hero>(pool: readonly T[], previous: ReadonlySet<string>): T[] {
  const cards = [...new Map(pool.map(hero => [hero.id, hero])).values()];
  for (let i = cards.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  const fresh: T[] = [];
  const returning: T[] = [];
  for (const hero of cards) (previous.has(hero.id) ? returning : fresh).push(hero);
  return fresh.concat(returning);
}
