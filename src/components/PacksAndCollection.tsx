import { HERO_BY_ID } from '../../shared/catalog';
import { getHeroImage } from '../../shared/image-manifest';
import { useState } from 'react';
import { PackageOpen, Sparkles } from 'lucide-react';
import {
  HEROES,
  Hero,
  RARITY_META,
  Rarity,
  UNIVERSE_META,
  Universe,
  rollRarity,
} from '../data/heroes';
import { HeroCard } from './HeroCard';

export interface OwnedCard {
  uid: string;
  heroId: string;
  rarity: Rarity;
}

interface PacksAndCollectionProps {
  mode: 'packs' | 'collection';
  coins?: number;
  cards: OwnedCard[];
  onSpendCoins?: (amount: number) => boolean;
  onAddCards: (newCards: OwnedCard[]) => void;
  onSellCard?: (uid: string, value: number) => void;
}

export function PacksAndCollection({
  mode,
  cards,
  onAddCards,
}: PacksAndCollectionProps) {
  const [opened, setOpened] = useState<{ hero: Hero; rarity: Rarity; uid: string }[]>([]);
  const [universeFilter, setUniverseFilter] = useState<Universe | 'all'>('all');
  const [rarityFilter, setRarityFilter] = useState<Rarity | 'all'>('all');

  const [ownedOnly, setOwnedOnly] = useState(false);
  const [query, setQuery] = useState('');
  const [portraitsOnly, setPortraitsOnly] = useState(false);
  const [limit, setLimit] = useState(24);
  const universes = Array.from(new Set(HEROES.map(h => h.universe)));
  const pool = HEROES.filter(h => universeFilter === 'all' || h.universe === universeFilter);
  const owned = new Set(cards.map(c => c.heroId).filter(id => HERO_BY_ID.has(id)));

  const openPack = () => {
    const pulled: { hero: Hero; rarity: Rarity; uid: string }[] = [];
    for (let i = 0; i < 5; i++) {
      const hero = pool[Math.floor(Math.random() * pool.length)];
      const rarity = i === 4 && Math.random() < 0.45 ? 'epic' : rollRarity();
      pulled.push({
        hero,
        rarity,
        uid: `${hero.id}-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
      });
    }
    setOpened(pulled);
    onAddCards(pulled.map((p) => ({ uid: p.uid, heroId: p.hero.id, rarity: p.rarity })));
  };

  const entries = ownedOnly ? cards : pool.map(h => ({
    uid: h.id, heroId: h.id, rarity: h.rarity,
  }));
  const search = query.trim().toLowerCase();
  const filteredCards = entries.filter(c => {
    const hero = HERO_BY_ID.get(c.heroId);
    return hero && (universeFilter === 'all' || hero.universe === universeFilter)
      && (rarityFilter === 'all' || c.rarity === rarityFilter)
      && (!portraitsOnly || getHeroImage(hero.id, hero.imageUrl).card)
      && [hero.name, hero.alias, hero.id].some(value => value.toLowerCase().includes(search));
  });

  if (mode === 'packs') {
    return (
      <div className="mx-auto max-w-5xl px-4 py-8">
        <div className="rounded-[16px] border border-white/[0.08] bg-[#151922] p-6 text-center sm:p-8">
          <h1 className="font-display text-[40px] leading-none text-[#F4F6FA]">
            HERO PACKS
          </h1>
          <p className="mx-auto mt-2 max-w-lg text-[14px] text-[#A3ABBA]">
            Open a 5-card pack from {pool.length} characters. Choose a collection or draw from the full roster.
          </p>
          <select aria-label="Pack collection" value={universeFilter}
            onChange={e => setUniverseFilter(e.target.value as Universe | 'all')}
            className="mx-auto mt-5 block min-h-11 rounded-xl border border-white/15 bg-[#151922] px-4 text-white">
            <option value="all">All collections</option>
            {universes.map(u => <option key={u} value={u}>{UNIVERSE_META[u].label} ({UNIVERSE_META[u].count})</option>)}
          </select>

          <button
            type="button"
            onClick={openPack}
            className="mt-6 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[12px] bg-[#D62F35] px-6 text-[16px] font-semibold text-[#F4F6FA] transition-colors hover:brightness-110"
          >
            <PackageOpen className="h-5 w-5" aria-hidden="true" />
            <span>Open 5-card pack</span>
          </button>
        </div>

        {opened.length > 0 && (
          <div className="mt-8">
            <h2 className="font-display flex items-center justify-center gap-2 text-[28px] leading-none text-[#F4F6FA]">
              <Sparkles className="h-5 w-5 text-[#FFC53D]" aria-hidden="true" />
              <span>YOUR PULLS</span>
            </h2>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-5">
              {opened.map((p, idx) => (
                <div
                  key={p.uid}
                  className="animate-burst-pop"
                  style={{ animationDelay: `${idx * 90}ms` }}
                >
                  <HeroCard hero={p.hero} rarityOverride={p.rarity} variant="grid" compact />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-[16px] border border-white/[0.08] bg-[#151922] p-5 sm:p-6">
        <div>
          <h1 className="font-display text-[28px] leading-none text-[#F4F6FA] sm:text-[40px]">
            COLLECTION
          </h1>
          <p className="mt-1 text-[14px] text-[#A3ABBA] tabular-nums">
            {cards.filter(c => HERO_BY_ID.has(c.heroId)).length} total cards · {owned.size} / {HEROES.length}
            {' '}heroes unlocked
          </p>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2" onChangeCapture={() => setLimit(24)}>
        {[false, true].map(value => (
          <button key={String(value)} type="button" aria-pressed={ownedOnly === value}
            onClick={() => { setOwnedOnly(value); setLimit(24); }}
            className="min-h-11 rounded-xl border border-white/15 px-4 font-semibold text-white aria-pressed:border-[#FFC53D] aria-pressed:text-[#FFC53D]">
            {value ? 'My cards' : 'All characters'}
          </button>
        ))}
        <input type="search" aria-label="Search characters" placeholder="Search by name or alias"
          value={query} onChange={e => setQuery(e.target.value)}
          className="min-h-11 min-w-0 flex-auto rounded-xl border border-white/15 bg-[#151922] px-4 text-white" />
        <label className="flex min-h-11 items-center gap-2 px-2 text-sm text-white">
          <input type="checkbox" checked={portraitsOnly} onChange={e => setPortraitsOnly(e.target.checked)} />
          With portraits
        </label>
      </div>
      {/* Filters */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => { setUniverseFilter('all'); setLimit(24); }}
          className={`inline-flex min-h-[44px] items-center rounded-[12px] border px-4 text-[14px] font-semibold transition-colors ${
            universeFilter === 'all'
              ? 'border-[#D62F35] bg-[#D62F35] text-[#F4F6FA]'
              : 'border-white/[0.08] bg-[#151922] text-[#F4F6FA] hover:border-white/20'
          }`}
        >
          All ({HEROES.length})
        </button>

        {universes.map((u) => (
          <button
            key={u}
            type="button"
            onClick={() => { setUniverseFilter(u); setLimit(24); }}
            className={`inline-flex min-h-[44px] items-center rounded-[12px] border px-4 text-[14px] font-semibold transition-colors ${
              universeFilter === u
                ? 'border-[#D62F35] bg-[#D62F35] text-[#F4F6FA]'
                : 'border-white/[0.08] bg-[#151922] text-[#F4F6FA] hover:border-white/20'
            }`}
          >
            {UNIVERSE_META[u].label} · {UNIVERSE_META[u].count}
          </button>
        ))}

        <select
          aria-label="Filter by rarity"
          value={rarityFilter}
          onChange={(e) => { setRarityFilter(e.target.value as Rarity | 'all'); setLimit(24); }}
          className="min-h-[44px] rounded-[12px] border border-white/[0.08] bg-[#151922] px-4 text-[14px] font-semibold text-[#F4F6FA] outline-none focus:border-[#FFC53D]"
        >
          <option value="all">All Rarities</option>
          {(Object.keys(RARITY_META) as Rarity[]).map((r) => (
            <option key={r} value={r}>
              {RARITY_META[r].label}
            </option>
          ))}
        </select>
      </div>

      <p aria-live="polite" className="mt-4 text-sm text-[#A3ABBA]">
        Showing {Math.min(limit, filteredCards.length)} of {filteredCards.length} {ownedOnly ? 'cards' : 'characters'}
      </p>
      {filteredCards.length === 0 ? (
        <div className="mt-6 rounded-[16px] border border-white/[0.08] bg-[#151922] p-8 text-center text-[14px] text-[#A3ABBA]">
          No matches. Try another collection or clear your filters.
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-4">
          {filteredCards.slice(0, limit).map((c) => {
            const hero = HERO_BY_ID.get(c.heroId)!;
            return (
              <div key={c.uid} className="flex flex-col gap-2">
                <HeroCard hero={hero} rarityOverride={c.rarity} variant="grid" compact />
                {!ownedOnly && (
                  <span className="text-center text-sm text-[#A3ABBA]">
                    {owned.has(hero.id) ? 'Owned' : 'Uncollected'}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
      {filteredCards.length > limit && (
        <button type="button" onClick={() => setLimit(n => n + 24)}
          className="mx-auto mt-6 block min-h-11 rounded-xl border border-white/20 px-6 font-semibold text-white">
          Show more
        </button>
      )}
    </div>
  );
}
