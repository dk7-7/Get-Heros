import { expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { BASE_HEROES } from '../shared/catalog';
import { ALL_UNIVERSES } from '../shared/types';
import { scanPortraits } from '../scripts/scan-portraits';

it('matches IDs, adds stable new cards across collections and rejects duplicates', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'portrait-test-'));
  try {
    for (const universe of ALL_UNIVERSES) {
      const dir = path.join(root, universe);
      fs.mkdirSync(dir);
      const hero = BASE_HEROES.find(h => h.universe === universe)!;
      fs.writeFileSync(path.join(dir, hero.id + '.png'), '');
      fs.writeFileSync(path.join(dir, 'Test Pilot.jpg'), '');
    }
    const result = scanPortraits(root, BASE_HEROES);
    expect(result.portraits.size).toBe(ALL_UNIVERSES.length * 2);
    expect(result.additions).toHaveLength(ALL_UNIVERSES.length);
    expect(result.additions.every(h => h.name === 'Test Pilot')).toBe(true);
    expect(scanPortraits(root, BASE_HEROES)).toEqual(result);
    fs.writeFileSync(path.join(root, 'marvel', 'Test Pilot.webp'), '');
    expect(() => scanPortraits(root, BASE_HEROES)).toThrow('Duplicate portrait');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
