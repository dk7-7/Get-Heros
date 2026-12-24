/**
 * Lists every hero currently missing a portrait image (source === 'placeholder').
 * Run with: npm run images:missing
 */
import fs from 'node:fs';
import path from 'node:path';
import { HEROES as allHeroes } from '../shared/catalog';
import type { Hero } from '../shared/types';
import type { ImageManifestEntry } from './build-image-manifest';

const DATA_DIR = path.resolve(process.cwd(), 'shared/data');
const MANIFEST_PATH = path.join(DATA_DIR, 'image-manifest.json');

function loadJson<T>(filePath: string, fallback: T): T {
  if (!fs.existsSync(filePath)) return fallback;
  return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as T;
}

const manifest = loadJson<Record<string, ImageManifestEntry>>(MANIFEST_PATH, {});

const missing = allHeroes.filter((h) => !manifest[h.id] || !manifest[h.id].card);

if (missing.length === 0) {
  console.log('All heroes have portrait images!');
} else {
  console.log(`Missing portrait images: ${missing.length}/${allHeroes.length}\n`);
  const byUniverse = new Map<string, Hero[]>();
  for (const h of missing) {
    const list = byUniverse.get(h.universe) ?? [];
    list.push(h);
    byUniverse.set(h.universe, list);
  }
  for (const [universe, list] of byUniverse.entries()) {
    console.log(`=== ${universe.toUpperCase()} (${list.length}) ===`);
    for (const h of list) {
      console.log(`  - ${h.id} (${h.name}) -> add public/heroes/${h.id}.webp`);
    }
    console.log('');
  }
}
