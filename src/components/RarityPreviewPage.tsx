import { useState } from 'react';
import { getHeroImage } from '../../shared/image-manifest';
import type { Rarity } from '../../shared/types';
import { HEROES, RARITY_META } from '../data/heroes';
import { ThemeToggleButton, useTheme } from '../utils/theme';
import { AuctionHeroCard, isNeonRarity } from './AuctionHeroCard';

const ALL_RARITIES: Rarity[] = [
  'common',
  'rare',
  'epic',
  'legendary',
  'ultra',
  'secret',
  'rainbow',
];

const UNIVERSE_GLOW: Record<string, string> = {
  marvel: 'rgba(239, 68, 68, 0.32)',
  pokemon: 'rgba(250, 204, 21, 0.26)',
  'dragon-ball': 'rgba(249, 115, 22, 0.32)',
  naruto: 'rgba(251, 146, 60, 0.30)',
  'ben-10': 'rgba(34, 197, 94, 0.28)',
};

export function RarityPreviewPage() {
  const { mode, resolved, cycleMode } = useTheme();
  const [lotCycle, setLotCycle] = useState(1);

  const sampleHeroes = ALL_RARITIES.map((rarity, idx) => {
    const match = HEROES.find((h) => h.rarity === rarity) ?? HEROES[idx % HEROES.length];
    return { rarity, hero: match };
  });

  return (
    <div className="arcade-arena min-h-screen px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="arcade-panel flex flex-wrap items-center justify-between gap-3 rounded-[16px] p-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
              Dev-Only Preview · {resolved.toUpperCase()} Theme
            </p>
            <h1 className="font-display text-[32px] leading-none text-[var(--text)]">
              ALL 7 AUCTION CARD RARITIES
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLotCycle((n) => n + 1)}
              className="arcade-btn-primary min-h-[44px] rounded-[10px] px-4 text-sm font-bold uppercase tracking-wide"
            >
              Replay Reveal
            </button>
            <ThemeToggleButton mode={mode} resolved={resolved} onCycle={cycleMode} />
          </div>
        </header>

        {/* All 7 Auction Hero Cards */}
        <section
          aria-label="All 7 Rarity Auction Cards"
          className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-4"
        >
          {sampleHeroes.map(({ rarity, hero }, idx) => (
            <div key={rarity} className="flex h-[440px] flex-col gap-2">
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-bold uppercase tracking-wider text-[var(--text)]">
                  {RARITY_META[rarity].label}
                </span>
                <span className="text-xs font-semibold text-[var(--muted)]">
                  {isNeonRarity(rarity) ? 'Neon' : 'Standard'}
                </span>
              </div>
              <AuctionHeroCard
                hero={{
                  id: hero.id,
                  name: hero.name,
                  alias: hero.alias,
                  species: hero.species,
                  alignment: hero.alignment,
                  role: hero.role,
                  rarity,
                  universe: hero.universe,
                  imageUrl: hero.imageUrl,
                  dailyModifier: 0,
                }}
                lotNumber={lotCycle * 10 + idx + 1}
                currentBid={15 + idx * 10}
                highBidderId="preview-bidder"
                highBidderName="Nova"
                resolution={null}
                wasOutbid={false}
                glowColor={UNIVERSE_GLOW[hero.universe] ?? 'rgba(249, 115, 22, 0.28)'}
              />
            </div>
          ))}
        </section>

        {/* Squad Tile Static Glow Comparison */}
        <section className="arcade-panel rounded-[16px] p-4">
          <h2 className="font-display text-[22px] leading-none text-[var(--text)]">
            SQUAD TILES (STATIC GLOW)
          </h2>
          <div className="mt-3 flex flex-wrap gap-3">
            {sampleHeroes.map(({ rarity, hero }, idx) => {
              const entry = getHeroImage(hero.id, hero.imageUrl);
              const src = entry.thumb ?? entry.card;
              const neon = isNeonRarity(rarity) ? rarity : null;
              return (
                <div key={rarity} className="flex flex-col items-center gap-1.5">
                  <div
                    data-rarity={rarity}
                    className={`relative flex h-[70px] w-[84px] flex-col items-center justify-center overflow-hidden rounded-[8px] border-2 border-[var(--border)] bg-[var(--surface-deep)] ${
                      neon ? `squad-tile-neon-${neon}` : ''
                    }`}
                  >
                    {src && (
                      <img
                        src={src}
                        alt={hero.name}
                        className={`h-full w-full ${
                          hero.universe === 'pokemon'
                            ? 'object-contain p-1 pb-5'
                            : 'object-cover object-[center_22%]'
                        }`}
                      />
                    )}
                    <span className="font-display absolute top-1 right-1 rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 text-[12px] leading-none tabular-nums text-[var(--money)]">
                      ${15 + idx * 10}
                    </span>
                    <div className="absolute inset-x-0 bottom-0 bg-[var(--surface)]/95 px-1 py-0.5 text-center">
                      <span className="line-clamp-1 text-[11px] font-bold leading-tight text-[var(--text)]">
                        {hero.name}
                      </span>
                    </div>
                  </div>
                  <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--muted)]">
                    {RARITY_META[rarity].label}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
