/**
 * Optional Comic Vine API fetcher (NON-COMMERCIAL use only, with attribution).
 *
 * Terms summary (https://comicvine.gamespot.com/api/):
 *   - Non-commercial apps only (commercial/ad-supported/IAP requires written permission).
 *   - Rate limit: 200 requests/resource/hour (we pause 1200ms between calls).
 *   - Caching is encouraged; attribution link to Comic Vine is required.
 *
 * Reads COMIC_VINE_API_KEY from .env (NEVER commit .env or put it in client code).
 * Skips any hero that already has a local file at public/heroes/<heroId>.webp.
 * Uses exact pinned IDs from shared/data/comicvine-ids.ts — never name search alone.
 *
 * Run with: npm run fetch:comicvine
 */
import fs from 'node:fs';
import path from 'node:path';
import { COMIC_VINE_CHARACTER_IDS } from '../shared/data/comicvine-ids';

const ROOT = process.cwd();
const ENV_PATH = path.join(ROOT, '.env');
const PUBLIC_HEROES_DIR = path.join(ROOT, 'public/heroes');
const CACHE_OUT = path.join(ROOT, 'shared/data/comicvine-cache.json');

function loadEnvKey(): string | null {
  if (process.env.COMIC_VINE_API_KEY) return process.env.COMIC_VINE_API_KEY.trim();
  if (!fs.existsSync(ENV_PATH)) return null;
  const lines = fs.readFileSync(ENV_PATH, 'utf-8').split(/\r?\n/);
  for (const line of lines) {
    const match = line.match(/^\s*COMIC_VINE_API_KEY\s*=\s*(.+)\s*$/);
    if (match) return match[1].trim().replace(/^["']|["']$/g, '');
  }
  return null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const apiKey = loadEnvKey();
  if (!apiKey) {
    console.error(
      'COMIC_VINE_API_KEY is not set in .env.\n' +
        'Copy .env.example to .env, add your free key from https://comicvine.gamespot.com/api/,\n' +
        'and rerun: npm run fetch:comicvine\n' +
        'Or place your own licensed WebP files directly in public/heroes/<heroId>.webp.'
    );
    process.exit(1);
  }

  let cache: Record<string, { card: string; thumb: string; creditUrl: string; focalPoint?: string }> = {};
  if (fs.existsSync(CACHE_OUT)) {
    cache = JSON.parse(fs.readFileSync(CACHE_OUT, 'utf-8'));
  }

  for (const [heroId, cvId] of Object.entries(COMIC_VINE_CHARACTER_IDS)) {
    const localPath = path.join(PUBLIC_HEROES_DIR, `${heroId}.webp`);
    if (fs.existsSync(localPath)) {
      console.log(`  [skip] ${heroId}: local file exists`);
      continue;
    }

    const url = `https://comicvine.gamespot.com/api/character/4005-${cvId}/?api_key=${encodeURIComponent(
      apiKey
    )}&format=json&field_list=id,name,image,site_detail_url`;

    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'HeroDraftsNonCommercialFanApp/2.0' },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as {
        status_code: number;
        error: string;
        results?: {
          name: string;
          site_detail_url?: string;
          image?: { super_url?: string; medium_url?: string; small_url?: string; thumb_url?: string };
        };
      };
      if (json.status_code !== 1 || !json.results?.image?.medium_url) {
        console.warn(`  [miss] ${heroId} (4005-${cvId}): ${json.error || 'no image'}`);
      } else {
        cache[heroId] = {
          card: json.results.image.super_url || json.results.image.medium_url,
          thumb: json.results.image.small_url || json.results.image.thumb_url || json.results.image.medium_url,
          creditUrl: json.results.site_detail_url || `https://comicvine.gamespot.com/character/4005-${cvId}/`,
          focalPoint: 'center 18%',
        };
        console.log(`  [ok]   ${heroId} -> ${json.results.name} (4005-${cvId})`);
      }
    } catch (err) {
      console.warn(`  [err]  ${heroId} (4005-${cvId}):`, err);
    }

    await sleep(1200);
  }

  fs.mkdirSync(path.dirname(CACHE_OUT), { recursive: true });
  fs.writeFileSync(CACHE_OUT, JSON.stringify(cache, null, 2));
  console.log(`\nSaved Comic Vine cache to ${CACHE_OUT}. Now run: npm run images:manifest`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
