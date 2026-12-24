import fs from 'node:fs';
import path from 'node:path';
import { ALL_UNIVERSES, type Hero } from '../shared/types';
import { fnv1aHash } from '../shared/rules';

export function scanPortraits(root: string, base: Hero[]) {
  const additions: Hero[] = [];
  const portraits = new Map<string, string>();
  const ids = new Set(base.map(h => h.id));
  for (const universe of ALL_UNIVERSES) {
    const dir = path.join(root, universe);
    if (!fs.existsSync(dir)) continue;
    const roster = base.filter(h => h.universe === universe);
    for (const file of fs.readdirSync(dir, {withFileTypes:true}).sort((a,b) => a.name.localeCompare(b.name))) {
      if (!file.isFile() || !/\.(webp|png|jpe?g|avif)$/i.test(file.name)) continue;
      const name = path.parse(file.name).name.trim().normalize('NFC');
      if (!name || /[<>&"]/.test(name)) throw new Error('Invalid portrait name: ' + file.name);
      const key = name.toLowerCase();
      const existing = roster.find(h => h.id === key) ?? roster.find(h => h.name.toLowerCase() === key);
      const id = existing?.id ?? 'local-' + universe + '-' + fnv1aHash(key).toString(36);
      if (portraits.has(id) || (!existing && ids.has(id))) throw new Error('Duplicate portrait: ' + file.name);
      portraits.set(id, universe + '/' + encodeURIComponent(file.name));
      ids.add(id);
      if (existing) continue;
      const stat = (index: number) => 45 + fnv1aHash(id + ':' + index) % 46;
      additions.push({
        id, name, universe, alias: name, alignment: 'Hero', rarity: 'rare',
        stats: { intelligence: stat(0), strength: stat(1), speed: stat(2),
          durability: stat(3), power: stat(4), combat: stat(5) },
        role: 'All-rounder', species: 'Unknown', emoji: '', tagline: '',
        accent: roster[0].accent, accentSecondary: roster[0].accentSecondary,
      });
    }
  }
  return { additions, portraits };
}
