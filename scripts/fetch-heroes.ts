/**
 * Rate-limited, retry-safe build-time data fetcher:
 *   - Pokémon (first 151) from PokéAPI -> shared/data/pokemon.json
 *   - Dragon Ball (60 curated) from AniList -> shared/data/dragon-ball.json
 *   - Naruto (60 curated) from AniList -> shared/data/naruto.json
 *
 * Ben 10 uses local files in public/heroes/<heroId>.webp only.
 * Run with: npm run fetch:heroes
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Hero, Rarity, Universe } from '../shared/types';
import { DRAGON_BALL_SEEDS, type CuratedCharacterSeed } from '../shared/data/dragon-ball';
import { MARVEL_HEROES } from '../shared/data/marvel';
import { NARUTO_SEEDS } from '../shared/data/naruto';

const OUT_DIR = path.resolve(process.cwd(), 'shared/data');
const POKEMON_OUT = path.join(OUT_DIR, 'pokemon.json');
const DB_OUT = path.join(OUT_DIR, 'dragon-ball.json');
const NARUTO_OUT = path.join(OUT_DIR, 'naruto.json');
const MARVEL_IMAGES_OUT = path.join(OUT_DIR, 'marvel-images.json');

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const scalePokemonStat = (v: number) => clamp(Math.round((v / 160) * 100), 15, 100);

function rarityFromBST(bst: number): Rarity {
  if (bst >= 600) return 'legendary';
  if (bst >= 520) return 'epic';
  if (bst >= 430) return 'rare';
  return 'common';
}

function titleCase(s: string): string {
  return s
    .split('-')
    .map((p) => (p ? p[0].toUpperCase() + p.slice(1) : ''))
    .join(' ');
}

async function fetchJsonWithRetry(url: string, init?: RequestInit, retries = 3): Promise<any> {
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(url, {
        ...init,
        signal: init?.signal ?? AbortSignal.timeout(12000),
      });
      if (res.status === 429) {
        await sleep(1600 * (i + 1));
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return await res.json();
    } catch (err) {
      if (i === retries - 1) throw err;
      await sleep(700 * (i + 1));
    }
  }
}

async function fetchAniListImages(ids: number[]): Promise<Map<number, string>> {
  const imageMap = new Map<number, string>();
  const uniqueIds = Array.from(new Set(ids.filter((id) => Number.isFinite(id) && id > 0)));
  const batchSize = 25;

  for (let i = 0; i < uniqueIds.length; i += batchSize) {
    const chunk = uniqueIds.slice(i, i + batchSize);
    const query = `
      query ($ids: [Int]) {
        Page(page: 1, perPage: 50) {
          characters(id_in: $ids) {
            id
            image { large medium }
          }
        }
      }
    `;
    try {
      const json = await fetchJsonWithRetry('https://graphql.anilist.co', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ query, variables: { ids: chunk } }),
      });
      const chars = json?.data?.Page?.characters ?? [];
      for (const c of chars) {
        const url = c?.image?.large ?? c?.image?.medium;
        if (url) imageMap.set(c.id, url);
      }
    } catch (err) {
      console.warn(`  AniList batch ${i} failed (continuing with placeholders):`, err);
    }
    await sleep(500);
  }

  return imageMap;
}

async function fetchDragonBallApiImages(): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const aliases: Record<string, string[]> = {
    frieza: ['freezer'],
    krillin: ['krilin'],
    tien: ['tenshinhan', 'tienshinhan'],
    masterroshi: ['masterroshi', 'roshi'],
    majinbuu: ['majinbuu', 'buu'],
    kidbuu: ['kidbuu', 'majinbuu'],
    superbuu: ['superbuu', 'majinbuu'],
    android17: ['android17'],
    android18: ['android18'],
    futuretrunks: ['trunks'],
    mrpopopo: ['mrpopo'],
    mrsatan: ['mrsatan', 'hercule'],
  };

  try {
    const json = await fetchJsonWithRetry('https://dragonball-api.com/api/characters?limit=100');
    const items = (json?.items ?? []) as Array<{ name?: string; image?: string }>;
    const byNorm = new Map<string, string>();
    for (const item of items) {
      if (item.name && item.image) {
        byNorm.set(norm(item.name), item.image);
      }
    }
    for (const seed of DRAGON_BALL_SEEDS) {
      const key = norm(seed.name);
      const direct = byNorm.get(key);
      if (direct) {
        map.set(seed.id, direct);
        continue;
      }
      const altList = aliases[key] ?? [];
      for (const alt of altList) {
        const hit = byNorm.get(alt);
        if (hit) {
          map.set(seed.id, hit);
          break;
        }
      }
    }
    console.log(`  Dragon Ball API matched ${map.size}/${DRAGON_BALL_SEEDS.length} portraits.`);
  } catch (err) {
    console.warn('  Dragon Ball API fetch failed (falling back to AniList):', err);
  }
  return map;
}

async function fetchMarvelSuperheroApiImages() {
  console.log(`Fetching Marvel portraits from Superhero API (akabab/superhero-api)...`);
  const result: Record<string, { imageUrl: string; imageCredit: string }> = {};
  try {
    const all = (await fetchJsonWithRetry(
      'https://akabab.github.io/superhero-api/api/all.json'
    )) as Array<{
      name?: string;
      biography?: { fullName?: string; publisher?: string; aliases?: string[] };
      images?: { lg?: string; md?: string; sm?: string };
    }>;

    const byNorm = new Map<string, string>();
    // Prefer Marvel Comics publisher entries first
    const sorted = [...all].sort((a, b) => {
      const am = a.biography?.publisher === 'Marvel Comics' ? 0 : 1;
      const bm = b.biography?.publisher === 'Marvel Comics' ? 0 : 1;
      return am - bm;
    });

    for (const entry of sorted) {
      const img = entry.images?.lg ?? entry.images?.md ?? entry.images?.sm;
      if (!img) continue;
      if (entry.name && !byNorm.has(norm(entry.name))) {
        byNorm.set(norm(entry.name), img);
      }
      if (entry.biography?.fullName && !byNorm.has(norm(entry.biography.fullName))) {
        byNorm.set(norm(entry.biography.fullName), img);
      }
      for (const al of entry.biography?.aliases ?? []) {
        if (al && al !== '-' && !byNorm.has(norm(al))) {
          byNorm.set(norm(al), img);
        }
      }
    }

    for (const hero of MARVEL_HEROES) {
      const img = byNorm.get(norm(hero.name)) ?? byNorm.get(norm(hero.alias));
      if (img) {
        result[hero.id] = {
          imageUrl: img,
          imageCredit: 'Superhero API (akabab/superhero-api)',
        };
      }
    }

    fs.writeFileSync(MARVEL_IMAGES_OUT, JSON.stringify(result, null, 2));
    console.log(
      `  Saved ${Object.keys(result).length}/${MARVEL_HEROES.length} Marvel image URLs -> ${MARVEL_IMAGES_OUT}`
    );
  } catch (err) {
    console.warn('  Superhero API fetch failed:', err);
  }
}

async function buildCuratedCollection(
  label: string,
  universe: Universe,
  seeds: CuratedCharacterSeed[],
  outFile: string,
  primaryImages?: Map<string, { url: string; credit: string }>
) {
  console.log(`Building ${label} (${seeds.length} characters)...`);
  const ids = seeds.map((s) => s.anilistId).filter((id): id is number => Boolean(id));
  const imageMap = ids.length > 0 ? await fetchAniListImages(ids) : new Map<number, string>();

  const heroes: Hero[] = seeds.map((seed) => {
    const primary = primaryImages?.get(seed.id);
    const anilistUrl = seed.anilistId ? imageMap.get(seed.anilistId) : undefined;
    const imageUrl = primary?.url ?? anilistUrl;
    const imageCredit = primary ? primary.credit : anilistUrl ? 'AniList (anilist.co)' : undefined;
    return {
      id: seed.id,
      name: seed.name,
      alias: seed.alias,
      universe,
      alignment: seed.alignment,
      rarity: seed.rarity,
      stats: seed.stats,
      role: seed.role,
      species: seed.species,
      emoji: '',
      accent: seed.accent,
      accentSecondary: seed.accentSecondary,
      tagline: `${seed.alias} · ${seed.role}`,
      imageUrl,
      imageCredit,
    };
  });

  fs.writeFileSync(outFile, JSON.stringify(heroes, null, 2));
  const withImg = heroes.filter((h) => Boolean(h.imageUrl)).length;
  console.log(`  Saved ${heroes.length} ${label} heroes (${withImg} with API images) -> ${outFile}`);
}

async function fetchPokemonIfNeeded() {
  const existing: Hero[] = fs.existsSync(POKEMON_OUT)
    ? (JSON.parse(fs.readFileSync(POKEMON_OUT, 'utf-8')) as Hero[])
    : [];
  const existingMap = new Map(existing.map((p) => [p.id, p]));
  if (existing.length >= 200 && !process.argv.includes('--refresh-pokemon')) {
    console.log('Keeping existing cached pokemon.json (200 Pokémon).');
    return;
  }
  const startId = existing.length > 0 && !process.argv.includes('--refresh-pokemon') ? existing.length + 1 : 1;
  console.log(`Fetching Pokémon #${startId}..#200 from PokéAPI...`);
  const results: Hero[] = startId > 1 ? [...existing] : [];
  const batchSize = 8;
  for (let start = startId; start <= 200; start += batchSize) {
    const ids = Array.from({ length: Math.min(batchSize, 201 - start) }, (_, i) => start + i);
    const batch = await Promise.all(
      ids.map(async (id) => {
        if (existingMap.has(`pokemon-${id}`) && !process.argv.includes('--refresh-pokemon')) {
          return existingMap.get(`pokemon-${id}`)!;
        }
        const data = await fetchJsonWithRetry(`https://pokeapi.co/api/v2/pokemon/${id}`);
        const statMap = new Map<string, number>();
        for (const s of data.stats as { base_stat: number; stat: { name: string } }[]) {
          statMap.set(s.stat.name, s.base_stat);
        }
        const hp = statMap.get('hp') ?? 50;
        const atk = statMap.get('attack') ?? 50;
        const def = statMap.get('defense') ?? 50;
        const spAtk = statMap.get('special-attack') ?? 50;
        const spDef = statMap.get('special-defense') ?? 50;
        const spd = statMap.get('speed') ?? 50;
        const bst = hp + atk + def + spAtk + spDef + spd;
        const primaryType: string = data.types?.[0]?.type?.name ?? 'normal';
        const artwork =
          data.sprites?.other?.['official-artwork']?.front_default ??
          data.sprites?.front_default ??
          undefined;
        return {
          id: `pokemon-${id}`,
          name: titleCase(data.name),
          alias: `#${String(id).padStart(3, '0')} · ${titleCase(primaryType)} Type`,
          universe: 'pokemon' as const,
          alignment: 'Hero' as const,
          rarity: rarityFromBST(bst),
          stats: {
            intelligence: scalePokemonStat(0.6 * spAtk + 0.4 * spDef),
            strength: scalePokemonStat(atk),
            speed: scalePokemonStat(spd),
            durability: scalePokemonStat(0.55 * hp + 0.45 * def),
            power: scalePokemonStat(spAtk),
            combat: scalePokemonStat(0.45 * atk + 0.3 * def + 0.25 * spd),
          },
          role: titleCase(primaryType),
          species: 'Pokémon',
          emoji: '',
          accent: '#facc15',
          accentSecondary: '#0e7490',
          tagline: `Kanto #${String(id).padStart(3, '0')} — Base Stat Total ${bst}.`,
          imageUrl: artwork,
          imageCredit: 'PokéAPI (pokeapi.co)',
        };
      })
    );
    results.push(...batch);
    await sleep(180);
  }
  fs.writeFileSync(POKEMON_OUT, JSON.stringify(results, null, 2));
  console.log(`  Saved ${results.length} Pokémon -> ${POKEMON_OUT}`);
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  await fetchPokemonIfNeeded();
  await fetchMarvelSuperheroApiImages();
  const dbApiMap = await fetchDragonBallApiImages();
  const dbPrimary = new Map<string, { url: string; credit: string }>();
  for (const [id, url] of dbApiMap.entries()) {
    dbPrimary.set(id, { url, credit: 'Dragon Ball API (dragonball-api.com)' });
  }
  await buildCuratedCollection('Dragon Ball', 'dragon-ball', DRAGON_BALL_SEEDS, DB_OUT, dbPrimary);
  await buildCuratedCollection('Naruto', 'naruto', NARUTO_SEEDS, NARUTO_OUT);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
