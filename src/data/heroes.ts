import { HEROES, collectionSize } from '../../shared/catalog';
import {
  getBasePower,
  getDailyPower,
  getSuggestedPriceFromPower,
  getUtcDateString,
} from '../../shared/rules';
import type {
  Alignment,
  Hero,
  HeroStats,
  Rarity,
  Universe,
} from '../../shared/types';

export type { Alignment, Hero, HeroStats, Rarity, Universe };

export { HEROES };

export const UNIVERSE_META: Record<
  Universe,
  {
    label: string;
    badgeClass: string;
    color: string;
    accent2: string;
    bg: string;
    icon: string;
    count: number;
    coverHeroId?: string;
  }
> = {
  pokemon: {
    label: 'Pokémon',
    badgeClass: 'bg-[#1d4ed8]/85 text-[#fde047] border-[#fde047]/40',
    color: '#facc15',
    accent2: '#0e7490',
    bg: 'linear-gradient(135deg, #172554 0%, #0e7490 100%)',
    icon: '',
    count: collectionSize('pokemon'),
    coverHeroId: 'pokemon-6',
  },
  'dragon-ball': {
    label: 'Dragon Ball',
    badgeClass: 'bg-[#ea580c]/90 text-[#fef08a] border-[#fde047]/40',
    color: '#f97316',
    accent2: '#1d4ed8',
    bg: 'linear-gradient(135deg, #7c2d12 0%, #1d4ed8 100%)',
    icon: '',
    count: collectionSize('dragon-ball'),
    coverHeroId: 'db-goku',
  },
  naruto: {
    label: 'Naruto',
    badgeClass: 'bg-[#c2410c]/90 text-white border-[#fb923c]/50',
    color: '#fb923c',
    accent2: '#991b1b',
    bg: 'linear-gradient(135deg, #431407 0%, #991b1b 100%)',
    icon: '',
    count: collectionSize('naruto'),
    coverHeroId: 'naruto-naruto',
  },
  'ben-10': {
    label: 'Ben 10',
    badgeClass: 'bg-[#15803d]/90 text-[#bbf7d0] border-[#4ade80]/50',
    color: '#22c55e',
    accent2: '#052e16',
    bg: 'linear-gradient(135deg, #052e16 0%, #166534 100%)',
    icon: '',
    count: collectionSize('ben-10'),
    coverHeroId: 'ben10-alien-x',
  },
  marvel: {
    label: 'Marvel',
    badgeClass: 'bg-[#e62429]/85 text-white border-white/25',
    color: '#ef4444',
    accent2: '#7f1d1d',
    bg: 'linear-gradient(135deg, #4b0d12 0%, #991b1b 100%)',
    icon: '',
    count: collectionSize('marvel'),
    coverHeroId: 'hulk',
  },
};

export const RARITY_META: Record<
  Rarity,
  { label: string; color: string; weight: number; sellValue: number; isHolo: boolean }
> = {
  common: { label: 'Common', color: '#94a3b8', weight: 46, sellValue: 15, isHolo: false },
  rare: { label: 'Rare', color: '#38bdf8', weight: 26, sellValue: 40, isHolo: false },
  epic: { label: 'Epic', color: '#c084fc', weight: 14, sellValue: 90, isHolo: false },
  legendary: { label: 'Legendary', color: '#fbbf24', weight: 8, sellValue: 200, isHolo: true },
  ultra: { label: 'Ultra Rare', color: '#2dd4bf', weight: 3.5, sellValue: 350, isHolo: true },
  secret: { label: 'Secret Rare', color: '#fb7185', weight: 1.8, sellValue: 600, isHolo: true },
  rainbow: { label: 'Rainbow', color: '#e879f9', weight: 0.7, sellValue: 1200, isHolo: true },
};

export const STAT_KEYS: { key: keyof HeroStats; label: string; short: string; color: string }[] = [
  { key: 'intelligence', label: 'Intelligence', short: 'INT', color: '#38bdf8' },
  { key: 'strength', label: 'Strength', short: 'STR', color: '#f87171' },
  { key: 'speed', label: 'Speed', short: 'SPD', color: '#facc15' },
  { key: 'durability', label: 'Durability', short: 'DUR', color: '#4ade80' },
  { key: 'power', label: 'Power', short: 'PWR', color: '#c084fc' },
  { key: 'combat', label: 'Combat', short: 'CMB', color: '#fb923c' },
];

export function heroTotalScore(hero: Hero): number {
  const s = hero.stats;
  return s.intelligence + s.strength + s.speed + s.durability + s.power + s.combat;
}

export function heroPowerRating(hero: Hero): number {
  return getBasePower(hero);
}

export function heroDailyInfo(hero: Hero, utcDate = getUtcDateString()) {
  return getDailyPower(hero, utcDate);
}

export function heroSuggestedPrice(hero: Hero): number {
  return getSuggestedPriceFromPower(getBasePower(hero));
}

export function rollRarity(): Rarity {
  const total = Object.values(RARITY_META).reduce((acc, r) => acc + r.weight, 0);
  let r = Math.random() * total;
  for (const [key, meta] of Object.entries(RARITY_META) as [Rarity, (typeof RARITY_META)[Rarity]][]) {
    r -= meta.weight;
    if (r <= 0) return key;
  }
  return 'common';
}

export function pickRandomHero(excludeIds: Set<string> = new Set()): Hero {
  const pool = HEROES.filter((h) => !excludeIds.has(h.id));
  const list = pool.length > 0 ? pool : HEROES;
  return list[Math.floor(Math.random() * list.length)];
}
