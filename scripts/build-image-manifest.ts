/**
 * Builds the single image manifest (shared/data/image-manifest.json) in priority order:
 *   1. Local file: public/heroes/<heroId>.webp (+ optional <heroId>-thumb.webp)
 *   2. Comic Vine cache (shared/data/comicvine-cache.json, written by npm run fetch:comicvine)
 *   3. PokéAPI / AniList cached imageUrl from the catalog
 *   4. Styled initials placeholder (no emoji)
 *
 * Run with: npm run images:manifest
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import overrides from '../shared/data/portrait-overrides.json';
import { BASE_HEROES } from '../shared/catalog';


export type ImageSourceKind = 'local' | 'comicvine' | 'pokeapi' | 'anilist' | 'placeholder';

export interface ImageManifestEntry {
  card: string | null;
  thumb: string | null;
  focalPoint: string;
  source: ImageSourceKind;
  credit: string;
  creditUrl?: string;
}

const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, 'shared/data');
const PUBLIC_HEROES_DIR = path.join(ROOT, 'public/heroes');
const MANIFEST_OUT = path.join(DATA_DIR, 'image-manifest.json');
const COMICVINE_CACHE = path.join(DATA_DIR, 'comicvine-cache.json');

function loadJson<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as T;
  } catch {
    return fallback;
  }
}

import { scanPortraits } from './scan-portraits';

async function main() {
  const { additions, portraits } = scanPortraits(PUBLIC_HEROES_DIR, BASE_HEROES);
  const allHeroes = [...BASE_HEROES, ...additions];
  fs.writeFileSync(path.join(DATA_DIR, 'imported.json'), JSON.stringify(additions, null, 2) + '\n');
  const cvCache = loadJson<Record<string, { card: string; thumb: string; creditUrl: string; focalPoint?: string }>>(
    COMICVINE_CACHE,
    {}
  );

  const manifest: Record<string, ImageManifestEntry> = {};
  const sources = new Map(Object.entries(overrides));
  const thumbDir = path.join(PUBLIC_HEROES_DIR, 'mapped-thumbs');
  fs.mkdirSync(thumbDir, { recursive: true });

  for (const hero of allHeroes) {
    // Resolve by stable ID before looking at the old cached artwork.
    const source = sources.get(hero.id);
    if (source) {
      const file = path.join(PUBLIC_HEROES_DIR, source);
      const target = path.join(thumbDir, hero.id + '.webp');
      const thumb = await sharp(file).rotate()
        .resize(144, 144, { fit: 'contain', background: '#00000000' })
        .webp({ quality: 85 }).toBuffer();
      if (!fs.existsSync(target) || !thumb.equals(fs.readFileSync(target))) {
        fs.writeFileSync(target, thumb);
      }
      manifest[hero.id] = {
        card: '/heroes/' + encodeURIComponent(source),
        thumb: '/heroes/mapped-thumbs/' + hero.id + '.webp',
        focalPoint: 'center 20%',
        source: 'local',
        credit: 'User-supplied portrait',
      };
      continue;
    }
    const portrait = (suffix: string) => ['webp', 'png', 'jpg', 'jpeg', 'avif']
      .map(ext => hero.id + suffix + '.' + ext)
      .find(file => fs.existsSync(path.join(PUBLIC_HEROES_DIR, file)));
    const card = portrait('') ?? portraits.get(hero.id);
    if (card) {
      const thumb = portrait('-thumb') ?? card;
      manifest[hero.id] = {
        card: '/heroes/' + card,
        thumb: '/heroes/' + thumb,
        focalPoint: 'center 20%',
        source: 'local',
        credit: 'Local licensed asset',
      };
      continue;
    }

    // 2. Comic Vine cache (fetched via exact ID only)
    const cv = cvCache[hero.id];
    if (cv?.card) {
      manifest[hero.id] = {
        card: cv.card,
        thumb: cv.thumb || cv.card,
        focalPoint: cv.focalPoint || 'center 18%',
        source: 'comicvine',
        credit: 'Comic Vine API (non-commercial)',
        creditUrl: cv.creditUrl,
      };
      continue;
    }

    // 3. PokéAPI / AniList cached URLs
    if (hero.imageUrl) {
      const isPokemon = hero.universe === 'pokemon';
      manifest[hero.id] = {
        card: hero.imageUrl,
        thumb: hero.imageUrl,
        focalPoint: isPokemon ? 'center center' : 'center 18%',
        source: isPokemon ? 'pokeapi' : 'anilist',
        credit: isPokemon ? 'PokéAPI (pokeapi.co)' : 'AniList (anilist.co)',
        creditUrl: isPokemon ? 'https://pokeapi.co/' : 'https://anilist.co/',
      };
      continue;
    }

    // 4. Styled initials placeholder (no emoji)
    manifest[hero.id] = {
      card: null,
      thumb: null,
      focalPoint: 'center center',
      source: 'placeholder',
      credit: 'Initials placeholder',
    };
  }

  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(MANIFEST_OUT, JSON.stringify(manifest, null, 2));
  const missing = allHeroes.filter(hero => !manifest[hero.id].card);
  const lines = ['# Missing portraits', '', 'Place these files in public/heroes using WebP, PNG, JPG, JPEG or AVIF.', ''];
  for (const universe of new Set(missing.map(hero => hero.universe))) {
    const group = missing.filter(hero => hero.universe === universe);
    lines.push('## ' + universe + ' (' + group.length + ')', '');
    for (const hero of group) lines.push('- ' + hero.name + ' — ' + hero.id + '.webp');
    lines.push('');
  }
  fs.mkdirSync(path.join(ROOT, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'docs/missing-portraits.md'), lines.join('\n'));

  const counts = Object.values(manifest).reduce<Record<string, number>>((acc, e) => {
    acc[e.source] = (acc[e.source] ?? 0) + 1;
    return acc;
  }, {});
  console.log(`Wrote ${MANIFEST_OUT} (${allHeroes.length} heroes):`, counts);
}

main();
