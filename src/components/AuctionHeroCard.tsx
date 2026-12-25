import { useEffect, useState, type RefObject } from 'react';
import { getHeroImage } from '../../shared/image-manifest';
import type { Rarity } from '../../shared/types';
import { RARITY_META } from '../data/heroes';

export type NeonRarity = 'legendary' | 'ultra' | 'secret' | 'rainbow';

export function isNeonRarity(rarity: Rarity): rarity is NeonRarity {
  return (
    rarity === 'legendary' ||
    rarity === 'ultra' ||
    rarity === 'secret' ||
    rarity === 'rainbow'
  );
}

/** Intentional geometric card-back emblem (no emoji, no initials). */
export function GeometricEmblem({ size = 36 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 112 112"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <circle cx="56" cy="56" r="48" stroke="#A3ABBA" strokeOpacity="0.4" strokeWidth="2" />
      <circle
        cx="56"
        cy="56"
        r="34"
        stroke="#F4F6FA"
        strokeOpacity="0.45"
        strokeWidth="1.5"
        strokeDasharray="6 4"
      />
      <polygon
        points="56,30 61,44 76,44 64,53 68,67 56,58 44,67 48,53 36,44 51,44"
        stroke="#F4F6FA"
        strokeWidth="2"
        fill="none"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export interface AuctionCardHeroData {
  id: string;
  name: string;
  alias: string;
  species: string;
  alignment: string;
  role: string;
  rarity: Rarity;
  universe: string;
  imageUrl?: string;
  dailyModifier: number;
}

export interface AuctionCardResolution {
  kind: 'sold' | 'forced' | 'unsold';
  price: number;
  winnerName: string | null;
}

interface AuctionHeroCardProps {
  hero: AuctionCardHeroData;
  lotNumber: number;
  totalLots?: number;
  currentBid: number;
  highBidderId: string | null;
  highBidderName: string | null;
  resolution: AuctionCardResolution | null;
  wasOutbid: boolean;
  glowColor: string;
  cardRef?: RefObject<HTMLElement>;
  priceValRef?: RefObject<HTMLSpanElement>;
  bidderNameRef?: RefObject<HTMLSpanElement>;
  stampRef?: RefObject<HTMLDivElement>;
  className?: string;
}

export function AuctionHeroCard({
  hero,
  lotNumber,
  totalLots,
  currentBid,
  highBidderId,
  highBidderName,
  resolution,
  wasOutbid,
  glowColor,
  cardRef,
  priceValRef,
  bidderNameRef,
  stampRef,
  className = '',
}: AuctionHeroCardProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const heroEntry = getHeroImage(hero.id, hero.imageUrl);
  const showHeroImg = Boolean(heroEntry.card) && !heroImgFailed;

  useEffect(() => {
    setHeroImgFailed(false);
  }, [hero.id, heroEntry.card]);

  const neonRarity = isNeonRarity(hero.rarity) ? hero.rarity : null;
  const rarityLabel = RARITY_META[hero.rarity]?.label ?? hero.rarity;

  const shownBid = resolution && resolution.price > 0 ? resolution.price : currentBid;
  const shownBidder =
    resolution && resolution.winnerName ? resolution.winnerName : highBidderName;

  return (
    <div className={`relative flex shrink-0 flex-col lg:min-h-0 lg:flex-1 ${className}`}>
      {/* Soft collection glow ONLY behind hero card */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-2 z-0 rounded-[16px] opacity-80 blur-[32px] lg:-inset-3 lg:blur-[44px]"
        style={{
          background: `radial-gradient(ellipse 72% 68% at 50% 44%, ${glowColor}, transparent 76%)`,
        }}
      />

      {/* Separate reveal ignition layer for neon rarities (clears on next lot) */}
      {neonRarity && (
        <div
          key={`ignite-${lotNumber}-${hero.id}`}
          aria-hidden="true"
          className={`auction-neon-ignite auction-neon-ignite-${neonRarity} pointer-events-none absolute -inset-[3px] z-[5] rounded-[20px]`}
        />
      )}

      {/* 1. CHARACTER CARD (thick rarity frame + neon tier effects outside art) */}
      <article
        key={lotNumber}
        ref={cardRef}
        data-rarity={hero.rarity}
        className={`rarity-frame-${hero.rarity} ${
          neonRarity ? `auction-neon-frame-${neonRarity}` : ''
        } relative z-10 flex h-[35dvh] min-h-[180px] max-h-[40dvh] flex-col overflow-hidden rounded-[18px] border-[3px] border-[var(--border)] p-[5px] shadow-[var(--arcade-shadow)] lg:h-auto lg:min-h-0 lg:max-h-[54dvh] lg:flex-1 xl:max-h-[55dvh]`}
        style={{ willChange: 'transform, opacity' }}
      >
        {/* Separate rotating / tracing neon border layer behind inner art box */}
        {neonRarity === 'secret' && (
          <div aria-hidden="true" className="auction-neon-tracer z-0" />
        )}
        {neonRarity === 'rainbow' && (
          <div aria-hidden="true" className="auction-neon-rainbow-spinner z-0" />
        )}

        <div className="relative z-10 flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden rounded-[12px] border-2 border-[var(--border)] bg-[#14082E]">
          {showHeroImg && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-8 scale-110 bg-cover opacity-75 blur-[36px] brightness-[0.34]"
              style={{
                backgroundImage: `url(${heroEntry.card})`,
                backgroundPosition: heroEntry.focalPoint || 'center 20%',
              }}
            />
          )}

          {showHeroImg ? (
            <img
              src={heroEntry.card!}
              alt={`${hero.name} artwork`}
              onError={() => setHeroImgFailed(true)}
              className="relative z-10 block h-[82%] max-h-[82%] w-auto max-w-[84%] object-contain"
              style={{
                objectPosition: heroEntry.focalPoint || 'center center',
                WebkitMaskImage:
                  'radial-gradient(ellipse 78% 82% at 50% 50%, #000 62%, transparent 100%)',
                maskImage:
                  'radial-gradient(ellipse 78% 82% at 50% 50%, #000 62%, transparent 100%)',
              }}
            />
          ) : (
            <div
              className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 pb-10"
              style={{
                backgroundImage:
                  'repeating-linear-gradient(45deg, rgba(255,255,255,0.03) 0, rgba(255,255,255,0.03) 2px, transparent 2px, transparent 10px)',
              }}
            >
              <GeometricEmblem size={96} />
              <span className="text-[12px] font-semibold uppercase tracking-wider text-[#A3ABBA]">
                Art Unavailable
              </span>
            </div>
          )}

          {/* Smooth edge vignette */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-20"
            style={{
              background:
                'linear-gradient(180deg, rgba(11,13,18,0.45) 0%, transparent 22%, transparent 58%, rgba(11,13,18,0.92) 100%), linear-gradient(90deg, rgba(11,13,18,0.55) 0%, transparent 18%, transparent 82%, rgba(11,13,18,0.55) 100%)',
            }}
          />

          {/* Top meta sticker badges (left) + CURRENT BID sticker (top right) */}
          <div className="absolute inset-x-2 top-2 z-30 flex items-start justify-between gap-2 lg:inset-x-4 lg:top-4">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`arcade-sticker inline-flex h-7 items-center rounded-[8px] px-2.5 text-[12px] font-extrabold uppercase tracking-wider ${
                  neonRarity
                    ? `auction-neon-badge-${neonRarity}`
                    : 'bg-[var(--blue)] text-[var(--blue-text)]'
                }`}
              >
                {rarityLabel}
              </span>
              <span className="arcade-sticker-alt inline-flex h-7 items-center rounded-[8px] bg-[var(--surface)] px-2.5 text-[12px] font-bold uppercase tracking-wider text-[var(--text)]">
                {hero.role}
              </span>
              {hero.dailyModifier !== 0 && (
                <span className="arcade-chip inline-flex h-7 items-center rounded-[8px] px-2 text-[12px] font-bold tabular-nums text-[var(--lead)]">
                  {hero.dailyModifier > 0 ? `+${hero.dailyModifier}` : hero.dailyModifier} today
                </span>
              )}
            </div>

            {/* Top-right Bid on Card */}
            <div className="arcade-sticker-alt flex min-w-[104px] shrink-0 flex-col items-end rounded-[12px] bg-[var(--surface)] px-3 py-1.5 text-right lg:min-w-[128px] lg:px-3.5 lg:py-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--muted)] lg:text-[11px]">
                CURRENT BID
              </span>
              {shownBid > 0 ? (
                <>
                  <span
                    ref={priceValRef}
                    className="font-display mt-0.5 inline-block text-[28px] leading-[0.95] tabular-nums text-[var(--money)] lg:text-[36px]"
                    style={{ willChange: 'transform, opacity' }}
                  >
                    ${shownBid}
                  </span>
                  {shownBidder && (
                    <span
                      ref={bidderNameRef}
                      key={`${lotNumber}-${highBidderId}-${shownBid}`}
                      className="mt-0.5 max-w-[128px] truncate text-[12px] font-bold leading-tight text-[var(--text)]"
                    >
                      {shownBidder}
                    </span>
                  )}
                  {wasOutbid && (
                    <span className="mt-0.5 text-[11px] font-bold text-[var(--urgent)]">
                      Outbid
                    </span>
                  )}
                </>
              ) : (
                <span className="font-display mt-1 text-[20px] leading-none tracking-wide text-[var(--muted)] lg:text-[24px]">
                  NO BIDS
                </span>
              )}
            </div>
          </div>

          {/* Hero Identity anchored bottom-left + Lot # bottom-right */}
          <div className="absolute inset-x-3 bottom-2 z-30 flex items-end justify-between gap-3 lg:inset-x-6 lg:bottom-3">
            <div className="min-w-0">
              <div className="inline-block max-w-full">
                <h1 className="font-display text-[28px] leading-[0.92] tracking-wide text-[#F4F6FA] sm:text-[34px] lg:text-[40px] xl:text-[48px]">
                  {hero.name}
                </h1>
                {neonRarity && (
                  <div
                    aria-hidden="true"
                    className={`auction-neon-underline-${neonRarity} mt-1 h-[3px] w-full rounded-full`}
                  />
                )}
              </div>
              <p className="mt-1 truncate text-[12px] font-medium text-[#A3ABBA] lg:mt-1.5 lg:text-[14px]">
                {hero.alias} · {hero.species} · {hero.alignment}
              </p>
            </div>

            <span className="font-display shrink-0 pb-0.5 text-[18px] leading-none tabular-nums text-[#D5CCF2] lg:text-[22px]">
              {totalLots !== undefined ? `Lot ${lotNumber} of ${totalLots}` : `#${String(lotNumber).padStart(3, '0')}`}
            </span>
          </div>

          {/* Gentle SOLD sticker stamp in lower third (keeps hero face visible) */}
          {resolution && (
            <div
              ref={stampRef}
              className="pointer-events-none absolute inset-x-0 bottom-14 z-40 flex justify-center lg:bottom-16"
              style={{ willChange: 'transform, opacity' }}
            >
              <div
                className={`arcade-sticker inline-flex flex-col items-center rounded-[12px] px-5 py-2 text-center ${
                  resolution.kind === 'unsold'
                    ? 'bg-[var(--surface)] text-[var(--muted)]'
                    : 'border-[var(--lead)] bg-[var(--surface)] text-[var(--text)]'
                }`}
              >
                <div className="font-display text-[30px] leading-none tracking-wider tabular-nums lg:text-[36px]">
                  {resolution.kind === 'sold'
                    ? `SOLD · $${resolution.price}`
                    : resolution.kind === 'forced'
                    ? 'ASSIGNED · $1'
                    : 'UNSOLD'}
                </div>
                {resolution.winnerName && (
                  <div className="mt-0.5 text-[12px] font-bold uppercase tracking-wider text-[var(--lead)]">
                    to {resolution.winnerName}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </article>
    </div>
  );
}
