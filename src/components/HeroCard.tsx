import { useRef, useState } from 'react';
import { getHeroImage } from '../../shared/image-manifest';
import {
  Hero,
  RARITY_META,
  Rarity,
  STAT_KEYS,
  UNIVERSE_META,
  heroPowerRating,
} from '../data/heroes';
import { CardBack } from './CardBack';

export type HeroCardVariant = 'auction' | 'grid' | 'compact';

interface HeroCardProps {
  hero: Hero;
  rarityOverride?: Rarity;
  variant?: HeroCardVariant;
  compact?: boolean;
  large?: boolean;
  priceTag?: number;
  serial?: string;
  selected?: boolean;
  onClick?: () => void;
  showStats?: boolean;
  badgeText?: string;
  dailyPower?: number;
  dailyModifier?: number;
  enableTilt?: boolean;
}

export function HeroCard({
  hero,
  rarityOverride,
  variant,
  compact = false,
  large = false,
  priceTag,
  serial,
  selected = false,
  onClick,
  showStats = true,
  badgeText,
  dailyPower,
  dailyModifier,
  enableTilt = false,
}: HeroCardProps) {
  const [failedId, setFailedId] = useState<string | null>(null);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });
  const cardRef = useRef<HTMLDivElement>(null);

  const resolvedVariant: HeroCardVariant =
    variant ?? (large ? 'auction' : compact ? 'compact' : 'grid');

  const rarity = rarityOverride ?? hero.rarity;
  const rarityMeta = RARITY_META[rarity];
  const universeMeta = UNIVERSE_META[hero.universe];
  const displayPower = dailyPower ?? heroPowerRating(hero);
  const imgEntry = getHeroImage(hero.id, hero.imageUrl);
  const showImage = Boolean(imgEntry.card) && failedId !== hero.id;

  const isAuction = resolvedVariant === 'auction';
  const isCompact = resolvedVariant === 'compact';

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!enableTilt || !cardRef.current) return;
    if (document.documentElement.dataset.lowEffects === 'true') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const rect = cardRef.current.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    setTilt({
      rx: (0.5 - py) * 6,
      ry: (px - 0.5) * 8,
      gx: px * 100,
      gy: py * 100,
      active: true,
    });
  };

  const resetTilt = () => {
    if (!enableTilt) return;
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });
  };

  const artHeightClass = isAuction
    ? 'min-h-[260px] sm:min-h-[340px] flex-1 basis-[68%]'
    : isCompact
    ? 'h-[168px]'
    : 'h-[232px] sm:h-[264px]';

  const nameClass = isAuction
    ? 'text-[40px] sm:text-[64px] leading-[0.9]'
    : isCompact
    ? 'text-[20px] leading-[1.0]'
    : 'text-[28px] leading-[0.95]';

  const statGridClass = isAuction
    ? 'grid-cols-3 sm:grid-cols-6 gap-x-4 gap-y-2'
    : isCompact
    ? 'grid-cols-3 gap-x-2 gap-y-2'
    : 'grid-cols-3 gap-x-3 gap-y-2';

  return (
    <div className="relative h-full w-full">
      {/* Subtle collection radial glow ONLY behind hero card */}
      {isAuction && (
        <div
          className="pointer-events-none absolute -inset-3 rounded-[16px] opacity-80 blur-[40px]"
          style={{
            background: `radial-gradient(ellipse 72% 68% at 50% 44%, ${universeMeta.color}55, ${universeMeta.color}1F 48%, transparent 78%)`,
          }}
          aria-hidden="true"
        />
      )}

      <article
        ref={cardRef}
        onClick={onClick}
        onPointerMove={handlePointerMove}
        onPointerLeave={resetTilt}
        role={onClick ? 'button' : undefined}
        tabIndex={onClick ? 0 : undefined}
        onKeyDown={
          onClick
            ? (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onClick();
                }
              }
            : undefined
        }
        className={`relative z-[1] flex h-full w-full flex-col overflow-hidden rounded-[16px] border bg-[#151922] transition-transform duration-150 ease-out will-change-transform ${
          selected ? 'border-[#FFC53D] ring-2 ring-[#FFC53D]' : 'border-white/[0.08]'
        } ${onClick ? 'cursor-pointer hover:-translate-y-0.5 hover:border-white/[0.16]' : ''}`}
        style={{
          boxShadow: isAuction ? 'var(--shadow-2)' : 'var(--shadow-1)',
          transform: tilt.active
            ? `perspective(950px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`
            : undefined,
        }}
      >
        {/* Full-art hero visual (>= 65% of card height) */}
        <div
          className={`relative w-full overflow-hidden bg-[#0B0D12] ${artHeightClass} ${
            rarityMeta.isHolo ? 'holo' : ''
          }`}
        >
          {showImage ? (
            <>
              {/* Blurred portrait ambience on wide auction stage */}
              {isAuction && (
                <div
                  className="pointer-events-none absolute -inset-6 scale-110 bg-cover opacity-55 blur-[32px] brightness-[0.35]"
                  style={{
                    backgroundImage: `url(${imgEntry.card})`,
                    backgroundPosition: imgEntry.focalPoint,
                  }}
                  aria-hidden="true"
                />
              )}
              <img
                src={imgEntry.card!}
                alt={hero.name}
                loading={isAuction ? 'eager' : 'lazy'}
                onError={() => setFailedId(hero.id)}
                className={`relative z-[1] block h-full w-full transition-transform duration-200 ${
                  isAuction || hero.universe === 'pokemon'
                    ? 'mx-auto object-contain object-bottom'
                    : 'object-cover'
                }`}
                style={{
                  objectPosition: isAuction ? 'center bottom' : imgEntry.focalPoint,
                  ...(tilt.active
                    ? {
                        transform: `translate3d(${(tilt.gx - 50) * -0.08}px, ${(tilt.gy - 50) * -0.08}px, 0) scale(1.03)`,
                      }
                    : {}),
                }}
              />
            </>
          ) : (
            <div className="relative z-[1] h-full w-full pb-14">
              <CardBack size={isAuction ? 'lg' : isCompact ? 'sm' : 'md'} />
            </div>
          )}

          {/* Clean dark tactical vignette for crisp text contrast */}
          <div
            className="pointer-events-none absolute inset-0 z-[2]"
            style={{
              background:
                'linear-gradient(180deg, rgba(11,13,18,0.58) 0%, transparent 24%, transparent 52%, rgba(21,25,34,0.96) 100%), linear-gradient(90deg, rgba(11,13,18,0.48) 0%, transparent 18%, transparent 82%, rgba(11,13,18,0.48) 100%)',
            }}
            aria-hidden="true"
          />

          {/* Top overlay meta chips (solid #0B0D12, zero glass blur) */}
          <div className="absolute inset-x-3 top-3 z-[3] flex items-start justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex h-7 items-center rounded-[8px] border border-white/[0.16] bg-[#0B0D12] px-2 text-xs font-semibold uppercase tracking-[0.05em] text-[#F4F6FA]">
                {universeMeta.label}
              </span>
              <span className="inline-flex h-7 items-center rounded-[8px] border border-white/[0.16] bg-[#0B0D12] px-2 text-xs font-semibold uppercase tracking-[0.05em] text-[#A3ABBA]">
                {badgeText ?? rarityMeta.label}
              </span>
              {priceTag !== undefined && (
                <span className="font-display tabular-nums inline-flex h-7 items-center rounded-[8px] border border-white/[0.16] bg-[#0B0D12] px-2 text-[20px] leading-none text-[#FFC53D]">
                  ${priceTag}
                </span>
              )}
            </div>

            <div className="flex shrink-0 flex-col items-center justify-center rounded-[12px] border border-white/[0.16] bg-[#0B0D12] px-2.5 py-1.5">
              <span className="text-xs font-semibold uppercase tracking-[0.08em] leading-none text-[#A3ABBA]">
                TOTAL
              </span>
              <span
                className={`font-display tabular-nums mt-0.5 leading-[0.95] text-[#F4F6FA] ${
                  isAuction ? 'text-[28px] sm:text-[40px]' : 'text-[28px]'
                }`}
              >
                {displayPower}
              </span>
            </div>
          </div>

          {/* Bottom identity overlay (full name, never truncated) */}
          <div className="absolute inset-x-4 bottom-3 z-[3] flex items-end justify-between gap-3">
            <div className="min-w-0">
              <h3
                className={`font-display tracking-[0.02em] text-[#F4F6FA] break-words ${nameClass}`}
              >
                {hero.name}
              </h3>
              {!isCompact && (
                <p className="mt-1 text-xs sm:text-sm font-medium text-[#A3ABBA]">
                  {hero.alias} · {hero.role}
                </p>
              )}
              {dailyModifier !== undefined && dailyModifier !== 0 && (
                <p className="mt-1 text-xs font-semibold tabular-nums text-[#F4F6FA]">
                  Daily {dailyModifier > 0 ? `+${dailyModifier}` : dailyModifier}
                </p>
              )}
            </div>

            {serial && (
              <span className="font-display tabular-nums hidden shrink-0 pb-1 text-[20px] leading-none text-[#A3ABBA] sm:inline">
                {serial}
              </span>
            )}
          </div>
        </div>

        {/* Full-width horizontal 6-stat matrix footer (solid #151922) */}
        {showStats && (
          <div
            className={`shrink-0 border-t border-white/[0.08] bg-[#151922] ${
              isAuction ? 'px-4 py-3 sm:px-6 sm:py-4' : isCompact ? 'px-2.5 py-2' : 'px-3 py-3'
            }`}
          >
            <div className={`grid ${statGridClass}`} aria-label="Character stats">
              {STAT_KEYS.map(({ key, short }) => {
                const val = hero.stats[key];
                const isHigh = val >= 85;
                return (
                  <div key={key} className="flex min-w-0 flex-col gap-1">
                    <div className="flex items-baseline justify-between gap-1">
                      <span className="text-xs font-semibold uppercase tracking-[0.06em] text-[#A3ABBA]">
                        {short}
                      </span>
                      <span
                        className={`font-display tabular-nums leading-none text-[#F4F6FA] ${
                          isAuction ? 'text-[20px] sm:text-[28px]' : 'text-[20px]'
                        }`}
                      >
                        {val}
                      </span>
                    </div>
                    <div className="h-[6px] w-full overflow-hidden rounded-[8px] bg-white/[0.08]">
                      <div
                        className="h-full origin-left rounded-[8px] transition-transform duration-300 ease-out"
                        style={{
                          transform: `scaleX(${Math.max(0.04, val / 100)})`,
                          backgroundColor: isHigh ? '#F4F6FA' : '#A3ABBA',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </article>
    </div>
  );
}
