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
        aria-label={onClick ? `Select ${hero.name}` : undefined}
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
        className={`rarity-frame-${rarity} relative z-[1] flex h-full w-full flex-col overflow-hidden rounded-[18px] border-[3px] border-[var(--border)] p-[4px] transition-transform duration-150 ease-out will-change-transform ${
          selected ? 'ring-4 ring-[var(--money)]' : ''
        } ${onClick ? 'cursor-pointer hover:-translate-y-0.5' : ''}`}
        style={{
          boxShadow: 'var(--arcade-shadow)',
          transform: tilt.active
            ? `perspective(950px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`
            : undefined,
        }}
      >
        {/* Full-art hero visual (>= 65% of card height) */}
        <div
          className={`relative w-full overflow-hidden rounded-t-[12px] border-2 border-[var(--border)] bg-[#14082E] ${artHeightClass} ${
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

          {/* Top overlay meta sticker chips */}
          <div className="absolute inset-x-3 top-3 z-[3] flex items-start justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="arcade-chip inline-flex h-7 items-center rounded-[8px] px-2 text-xs font-bold uppercase tracking-[0.05em] text-[var(--text)]">
                {universeMeta.label}
              </span>
              <span className="arcade-chip inline-flex h-7 items-center rounded-[8px] px-2 text-xs font-bold uppercase tracking-[0.05em] text-[var(--muted)]">
                {badgeText ?? rarityMeta.label}
              </span>
              {priceTag !== undefined && (
                <span className="arcade-chip font-display tabular-nums inline-flex h-7 items-center rounded-[8px] px-2 text-[20px] leading-none text-[var(--money)]">
                  ${priceTag}
                </span>
              )}
            </div>

            <div className="arcade-chip flex shrink-0 flex-col items-center justify-center rounded-[12px] px-2.5 py-1.5">
              <span className="text-xs font-bold uppercase tracking-[0.08em] leading-none text-[var(--muted)]">
                TOTAL
              </span>
              <span
                className={`font-display tabular-nums mt-0.5 leading-[0.95] text-[var(--money)] ${
                  isAuction ? 'text-[28px] sm:text-[40px]' : 'text-[28px]'
                }`}
              >
                {displayPower}
              </span>
            </div>
          </div>

          {/* Bottom identity overlay (dark vignette stays behind white name for contrast) */}
          <div className="absolute inset-x-4 bottom-3 z-[3] flex items-end justify-between gap-3">
            <div className="min-w-0">
              <h3
                className={`font-display tracking-[0.02em] text-[#FFF8EC] break-words ${nameClass}`}
              >
                {hero.name}
              </h3>
              {!isCompact && (
                <p className="mt-1 text-xs sm:text-sm font-medium text-[#D5CCF2]">
                  {hero.alias} · {hero.role}
                </p>
              )}
              {dailyModifier !== undefined && dailyModifier !== 0 && (
                <p className="mt-1 text-xs font-bold tabular-nums text-[#B6FF3B]">
                  Daily {dailyModifier > 0 ? `+${dailyModifier}` : dailyModifier}
                </p>
              )}
            </div>

            {serial && (
              <span className="font-display tabular-nums hidden shrink-0 pb-1 text-[20px] leading-none text-[#D5CCF2] sm:inline">
                {serial}
              </span>
            )}
          </div>
        </div>

        {/* Full-width horizontal 6-stat matrix footer */}
        {showStats && (
          <div
            className={`shrink-0 rounded-b-[12px] border-x-2 border-b-2 border-[var(--border)] bg-[var(--surface)] ${
              isAuction ? 'px-4 py-3 sm:px-6 sm:py-4' : isCompact ? 'px-2.5 py-2' : 'px-3 py-3'
            }`}
          >
            <div className={`grid ${statGridClass}`} aria-label="Character stats">
              {STAT_KEYS.map(({ key, short, color }) => {
                const val = hero.stats[key];
                return (
                  <div key={key} className="flex min-w-0 flex-col gap-1">
                    <div className="flex items-baseline justify-between gap-1">
                      <span className="text-xs font-bold uppercase tracking-[0.06em] text-[var(--muted)]">
                        {short}
                      </span>
                      <span
                        className={`font-display tabular-nums leading-none text-[var(--text)] ${
                          isAuction ? 'text-[20px] sm:text-[28px]' : 'text-[20px]'
                        }`}
                      >
                        {val}
                      </span>
                    </div>
                    <div className="h-[6px] w-full overflow-hidden rounded-[8px] border border-[var(--border)] bg-[var(--surface-deep)]">
                      <div
                        className="h-full origin-left rounded-[8px] transition-transform duration-300 ease-out"
                        style={{
                          transform: `scaleX(${Math.max(0.04, val / 100)})`,
                          backgroundColor: color,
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
