import { HEROES } from '../shared/catalog';
import manifest from '../shared/data/image-manifest.json';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CORE_HEROES } from '../shared/data/core-heroes';
import { BEN10_HEROES } from '../shared/data/ben-10';
import { getBasePower, sanitizeRoomSettings } from '../shared/rules';
import { ALL_UNIVERSES, type Hero, type Universe } from '../shared/types';

function loadJson(file: string): Hero[] {
  return JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'shared/data', file), 'utf-8')
  ) as Hero[];
}

const pokemon = loadJson('pokemon.json');
const dragonBall = loadJson('dragon-ball.json');
const naruto = loadJson('naruto.json');

const ALL_HEROES: Hero[] = [
  ...CORE_HEROES,
  ...pokemon,
  ...dragonBall,
  ...naruto,
  ...BEN10_HEROES,
];

describe('Collections integrity & balance', () => {
  it('has expected counts for every collection', () => {
    expect(pokemon).toHaveLength(200);
    expect(dragonBall).toHaveLength(70);
    expect(naruto).toHaveLength(70);
    expect(BEN10_HEROES).toHaveLength(70);
    expect(CORE_HEROES).toHaveLength(100);
  });

  it('has zero duplicate hero IDs across all collections', () => {
    const ids = ALL_HEROES.map((h) => h.id);
    const unique = new Set(ids);
    expect(unique.size).toBe(ids.length);
  });

  it('indexes all active cards', () => {
    expect(ALL_UNIVERSES).toHaveLength(5);
    expect(HEROES.every(h => ALL_UNIVERSES.includes(h.universe))).toBe(true);
    expect(Object.keys(manifest).sort()).toEqual(HEROES.map(h => h.id).sort());
  });

  it('supports every collection alone and Mixed for 2 and 10 players', () => {
    for (const u of ALL_UNIVERSES) {
      const pool = ALL_HEROES.filter((h) => h.universe === u);
      const maxSlotsFor2 = Math.floor(pool.length / 2);
      const maxSlotsFor10 = Math.floor(pool.length / 10);

      expect(
        sanitizeRoomSettings({
          maxPlayers: 2,
          slotsPerPlayer: Math.min(5, maxSlotsFor2),
          skipsPerPlayer: 3,
          bidTimerSeconds: 20,
          collectionMode: u,
          universes: [u],
        }).ok
      ).toBe(true);

      if (pool.length >= 20) {
        expect(maxSlotsFor10).toBeGreaterThanOrEqual(2);
      } else {
        // Small sets (Marvel=10, SW=8, ME=8, Invincible=8) properly report maxSlots < 2 for 10 players
        expect(maxSlotsFor10).toBeLessThan(2);
      }
    }

    // Mixed with all collections handles 10 players x 10 slots easily
    expect(ALL_HEROES.length).toBeGreaterThanOrEqual(100);
    expect(
      sanitizeRoomSettings({
        maxPlayers: 10,
        slotsPerPlayer: 10,
        skipsPerPlayer: 3,
        bidTimerSeconds: 20,
        collectionMode: 'mixed',
        universes: ALL_UNIVERSES,
      }).ok
    ).toBe(true);
  });

  it('keeps Dragon Ball, Naruto, Ben 10, and Core heroes reasonably balanced', () => {
    const avg = (list: Hero[]) =>
      list.reduce((sum, h) => sum + getBasePower(h), 0) / list.length;

    const dbAvg = avg(dragonBall);
    const narutoAvg = avg(naruto);
    const ben10Avg = avg(BEN10_HEROES);
    const coreAvg = avg(CORE_HEROES);

    for (const value of [dbAvg, narutoAvg, ben10Avg, coreAvg]) {
      expect(value).toBeGreaterThanOrEqual(330);
      expect(value).toBeLessThanOrEqual(492);
    }
  });
});
