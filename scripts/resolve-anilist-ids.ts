/**
 * Looks up exact AniList character IDs for Dragon Ball, Naruto, and Anime characters
 * missing an `anilistId` (and verifies `db-gohan` / `db-frieza`), filtering by series
 * media title to avoid wrong-character collisions.
 *
 * Outputs resolved IDs to shared/data/anilist-resolved.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { DRAGON_BALL_SEEDS } from '../shared/data/dragon-ball';
import { NARUTO_SEEDS } from '../shared/data/naruto';

const OUT = path.resolve(process.cwd(), 'shared/data/anilist-resolved.json');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const QUERY = `
  query ($search: String) {
    Page(page: 1, perPage: 10) {
      characters(search: $search, sort: FAVOURITES_DESC) {
        id
        name { full }
        image { large }
        media(page: 1, perPage: 5) {
          nodes { title { romaji english } }
        }
      }
    }
  }
`;

async function searchCharacter(
  name: string,
  mediaRegex: RegExp
): Promise<{ id: number; full: string; image: string } | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch('https://graphql.anilist.co', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ query: QUERY, variables: { search: name } }),
      });
      if (res.status === 429) {
        await sleep(2500 * (attempt + 1));
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as any;
      const chars = json?.data?.Page?.characters ?? [];
      for (const c of chars) {
        const titles: string[] = (c.media?.nodes ?? []).flatMap((n: any) =>
          [n?.title?.romaji, n?.title?.english].filter(Boolean)
        );
        if (titles.some((t) => mediaRegex.test(t)) && c.image?.large) {
          return { id: c.id, full: c.name?.full ?? name, image: c.image.large };
        }
      }
      return null;
    } catch {
      await sleep(1000);
    }
  }
  return null;
}

function cleanSearchName(name: string): string {
  return name
    .replace(/\([^)]*\)/g, '')
    .replace(/^(Future|Kid|Super|Majin|Master|Captain|Lady|Grandpa)\s+/i, (m) =>
      m.toLowerCase().startsWith('master') || m.toLowerCase().startsWith('captain') || m.toLowerCase().startsWith('lady')
        ? ''
        : m
    )
    .trim();
}

async function main() {
  const resolved: Record<string, { anilistId: number; matchedName: string; image: string }> = {};

  // Check all DB missing + db-gohan + db-frieza
  const dbTargets = DRAGON_BALL_SEEDS.filter(
    (s) => !s.anilistId || s.id === 'db-gohan' || s.id === 'db-frieza'
  );
  console.log(`Resolving ${dbTargets.length} Dragon Ball characters...`);
  for (const s of dbTargets) {
    const q = s.id === 'db-gohan' ? 'Son Gohan' : s.id === 'db-frieza' ? 'Frieza' : cleanSearchName(s.name);
    const match = await searchCharacter(q, /dragon ball/i);
    if (match) {
      resolved[s.id] = { anilistId: match.id, matchedName: match.full, image: match.image };
      console.log(`  [DB] ${s.id} -> ${match.id} (${match.full})`);
    } else {
      console.log(`  [DB] ${s.id} -> NOT FOUND`);
    }
    await sleep(750);
  }

  // Check all Naruto missing
  const narutoTargets = NARUTO_SEEDS.filter((s) => !s.anilistId);
  console.log(`Resolving ${narutoTargets.length} Naruto characters...`);
  for (const s of narutoTargets) {
    const q = cleanSearchName(s.name);
    const match = await searchCharacter(q, /naruto|boruto/i);
    if (match) {
      resolved[s.id] = { anilistId: match.id, matchedName: match.full, image: match.image };
      console.log(`  [Naruto] ${s.id} -> ${match.id} (${match.full})`);
    } else {
      console.log(`  [Naruto] ${s.id} -> NOT FOUND`);
    }
    await sleep(750);
  }

  // Check Yor Forger
  const yor = await searchCharacter('Yor Forger', /spy/i);
  if (yor) {
    resolved['anime-yor'] = { anilistId: yor.id, matchedName: yor.full, image: yor.image };
    console.log(`  [Anime] anime-yor -> ${yor.id} (${yor.full})`);
  }

  fs.writeFileSync(OUT, JSON.stringify(resolved, null, 2));
  console.log(`\nResolved ${Object.keys(resolved).length} AniList IDs -> ${OUT}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
