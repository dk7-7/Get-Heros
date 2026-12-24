import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  LogOut,
  SlidersHorizontal,
  Vibrate,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import type { RoomPlayer, RoomSnapshot } from '../../shared/types';
import {
  calculateMaxBid,
  getAdjustedHeroStats,
  getEmptySlots,
} from '../../shared/rules';
import { getHeroImage } from '../../shared/image-manifest';
import { UNIVERSE_META } from '../data/heroes';
import { sfx, useGamePreferences } from '../utils/sound';
import { HeroThumb } from './HeroThumb';

interface AuctionStageProps {
  snapshot: RoomSnapshot;
  me: RoomPlayer;
  nowMs: number;
  clockOffset: number;
  error: string | null;
  onBid: (amount: number) => void;
  onSkip: () => void;
  onLeave: () => void;
  pendingAction?: 'bid' | 'skip' | null;
}

const UNIVERSE_GLOW: Record<string, string> = {
  marvel: 'rgba(239, 68, 68, 0.32)',
  pokemon: 'rgba(250, 204, 21, 0.26)',
  'dragon-ball': 'rgba(249, 115, 22, 0.32)',
  naruto: 'rgba(251, 146, 60, 0.30)',
  'ben-10': 'rgba(34, 197, 94, 0.28)',
};

const STAT_META = [
  { key: 'intelligence', label: 'INT', color: '#38BDF8' },
  { key: 'strength', label: 'STR', color: '#EF4444' },
  { key: 'speed', label: 'SPD', color: '#FACC15' },
  { key: 'durability', label: 'DUR', color: '#22C55E' },
  { key: 'power', label: 'PWR', color: '#A855F7' },
  { key: 'combat', label: 'CMB', color: '#F97316' },
] as const;

/** Intentional geometric card-back emblem (no emoji, no initials). */
function GeometricEmblem({ size = 36 }: { size?: number }) {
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

/** Squad tile image with safe onError fallback to geometric CardBack emblem. */
function SquadTile({
  hero,
  price,
}: {
  hero: RoomPlayer['squad'][number]['hero'];
  price: number;
}) {
  const [failed, setFailed] = useState(false);
  const entry = getHeroImage(hero.id, hero.imageUrl);
  const src = entry.thumb ?? entry.card;

  useEffect(() => {
    setFailed(false);
  }, [hero.id, src]);

  return (
    <div
      className="relative flex h-[64px] w-[78px] shrink-0 flex-col items-center justify-center overflow-hidden rounded-[8px] border border-white/10 bg-[#0B0D12] lg:h-[60px] lg:w-auto xl:h-[70px]"
      title={`${hero.name} — $${price}`}
    >
      {src && !failed ? (
        <img
          src={src}
          alt={hero.name}
          loading="lazy"
          onError={() => setFailed(true)}
          className={`h-full w-full ${
            hero.universe === 'pokemon' ? 'object-contain p-1 pb-5' : 'object-cover object-[center_22%]'
          }`}
        />
      ) : (
        <div
          className="flex h-full w-full items-center justify-center pb-4"
          style={{
            backgroundImage:
              'repeating-linear-gradient(45deg, rgba(255,255,255,0.03) 0, rgba(255,255,255,0.03) 2px, transparent 2px, transparent 10px)',
          }}
        >
          <GeometricEmblem size={28} />
        </div>
      )}
      <span className="font-display absolute top-1 right-1 rounded bg-[#0B0D12]/90 px-1.5 py-0.5 text-[12px] leading-none tabular-nums text-[#FFC53D]">
        ${price}
      </span>
      <div className="absolute inset-x-0 bottom-0 bg-[#0B0D12]/90 px-1 py-0.5 text-center">
        <span className="line-clamp-2 break-words text-[11px] font-semibold leading-tight text-[#F4F6FA]">
          {hero.name}
        </span>
      </div>
    </div>
  );
}

export function AuctionStage({
  snapshot,
  me,
  nowMs,
  clockOffset,
  error,
  onBid,
  onSkip,
  onLeave,
  pendingAction = null,
}: AuctionStageProps) {
  const auction = snapshot.auction;
  const { prefs, updatePrefs } = useGamePreferences();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [outbidFlash, setOutbidFlash] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [bidAmount, setBidAmount] = useState(1);
  const [priceLockActive, setPriceLockActive] = useState(false);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [statsBarReady, setStatsBarReady] = useState(true);

  const prevLeaderRef = useRef<string | null>(null);
  const prevLotRef = useRef<number | null>(null);
  const prevBidRef = useRef<number>(0);
  const prevSecondRef = useRef<number | null>(null);
  const prevResLotRef = useRef<number | null>(null);
  const lotForBidRef = useRef<number | null>(null);
  const bidForLockRef = useRef<number>(0);
  const lockTimerRef = useRef<number | null>(null);
  const lastBidClickRef = useRef<number>(0);

  useEffect(() => {
    setHeroImgFailed(false);
  }, [auction?.lotNumber, auction?.currentHero.id]);

  // Animate stat bars from 0% -> value under 0.5s on each new lot (off for reduced motion)
  useEffect(() => {
    if (!auction) return;
    const reduced =
      prefs.lowEffects ||
      (typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    if (reduced) {
      setStatsBarReady(true);
      return;
    }
    setStatsBarReady(false);
    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => setStatsBarReady(true));
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
    };
  }, [auction?.lotNumber, prefs.lowEffects]);

  // Sound & key-moment triggers
  useEffect(() => {
    if (!auction) return;
    if (prevLotRef.current !== auction.lotNumber) {
      prevLotRef.current = auction.lotNumber;
      prevBidRef.current = auction.currentBid;
      prevLeaderRef.current = auction.highBidderId;
      prevSecondRef.current = null;
      setOutbidFlash(false);
      sfx.reveal(prefs);
      return;
    }

    if (auction.currentBid > prevBidRef.current) {
      if (prevLeaderRef.current === me.id && auction.highBidderId !== me.id) {
        setOutbidFlash(true);
        sfx.outbid(prefs);
      } else {
        if (auction.highBidderId === me.id) setOutbidFlash(false);
        sfx.bid(prefs);
      }
      prevBidRef.current = auction.currentBid;
      prevLeaderRef.current = auction.highBidderId;
    }

    if (
      auction.lastResolution &&
      prevResLotRef.current !== auction.lastResolution.lotNumber
    ) {
      prevResLotRef.current = auction.lastResolution.lotNumber;
      if (auction.lastResolution.kind !== 'unsold') {
        sfx.sold(prefs);
      }
    }
  }, [auction, me.id, prefs]);

  // Timer computation
  const remainingMs = auction ? Math.max(0, auction.endsAt - (nowMs + clockOffset)) : 0;
  const secondsLeft = Math.ceil(remainingMs / 1000);
  const timerPct = auction && auction.timerDurationMs > 0
    ? Math.max(0, Math.min(100, (remainingMs / auction.timerDurationMs) * 100))
    : 0;

  useEffect(() => {
    if (!snapshot.settings.timerEnabled || snapshot.phase !== 'bidding' || !auction) return;
    if (prevSecondRef.current === secondsLeft) return;
    prevSecondRef.current = secondsLeft;
    if (secondsLeft > 0 && secondsLeft <= 5) {
      sfx.tick(prefs, true);
    }
  }, [secondsLeft, snapshot.phase, snapshot.settings.timerEnabled, auction, prefs]);

  // Keyboard shortcuts (1/2/3 add $1/$5/$10, Enter bids, S skips, M mutes)
  useEffect(() => {
    if (!auction) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'm' || e.key === 'M') {
        updatePrefs({ muted: !prefs.muted });
        return;
      }
      if (snapshot.phase !== 'bidding') return;
      const empty = getEmptySlots(me, snapshot.settings.slotsPerPlayer);
      const maxB = calculateMaxBid(me, snapshot.settings.slotsPerPlayer);
      const leader = auction.highBidderId === me.id;
      const waitingOpener = !auction.openerActed && auction.openerId !== me.id;
      if (empty <= 0 || me.skippedThisLot || leader || waitingOpener) return;

      const floor = auction.currentBid + 1;
      if (e.key === '1') {
        setBidAmount((v) => (Math.max(floor, v) + 1 <= maxB ? Math.max(floor, v) + 1 : v));
      } else if (e.key === '2') {
        setBidAmount((v) => (Math.max(floor, v) + 5 <= maxB ? Math.max(floor, v) + 5 : v));
      } else if (e.key === '3') {
        setBidAmount((v) => (Math.max(floor, v) + 10 <= maxB ? Math.max(floor, v) + 10 : v));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (priceLockActive || pendingAction !== null) return;
        const clamped = Math.max(floor, Math.min(maxB, bidAmount));
        if (clamped > auction.currentBid && clamped <= maxB && maxB >= floor) {
          const now = Date.now();
          if (now - lastBidClickRef.current < 250) return;
          lastBidClickRef.current = now;
          onBid(clamped);
        }
      } else if (e.key === 's' || e.key === 'S') {
        if (!auction.openerActed && (me.skipsLeft ?? 0) <= 0) return;
        onSkip();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    auction,
    me,
    snapshot.phase,
    snapshot.settings.slotsPerPlayer,
    bidAmount,
    priceLockActive,
    pendingAction,
    onBid,
    onSkip,
    prefs.muted,
    updatePrefs,
  ]);

  const emptySlots = getEmptySlots(me, snapshot.settings.slotsPerPlayer);
  const maxBid = calculateMaxBid(me, snapshot.settings.slotsPerPlayer);
  const minValidBid = (auction?.currentBid ?? 0) + 1;

  useEffect(() => {
    if (!auction) return;
    if (lotForBidRef.current !== auction.lotNumber) {
      lotForBidRef.current = auction.lotNumber;
      bidForLockRef.current = auction.currentBid;
      if (lockTimerRef.current) {
        window.clearTimeout(lockTimerRef.current);
        lockTimerRef.current = null;
      }
      setPriceLockActive(false);
      setBidAmount(Math.max(1, Math.min(Math.max(1, maxBid), auction.currentBid + 1)));
      return;
    }

    if (auction.currentBid !== bidForLockRef.current) {
      bidForLockRef.current = auction.currentBid;
      const floor = auction.currentBid + 1;
      setBidAmount((prev) => Math.max(1, Math.min(Math.max(1, maxBid), Math.max(floor, prev))));
      if (lockTimerRef.current) window.clearTimeout(lockTimerRef.current);
      setPriceLockActive(true);
      lockTimerRef.current = window.setTimeout(() => {
        setPriceLockActive(false);
        lockTimerRef.current = null;
      }, 300);
    }
  }, [auction?.lotNumber, auction?.currentBid, maxBid]);

  useEffect(() => {
    return () => {
      if (lockTimerRef.current) window.clearTimeout(lockTimerRef.current);
    };
  }, []);

  if (!auction) return null;
  const resolution = auction.lastResolution;
  const isResolved = snapshot.phase !== 'bidding' || resolution !== null;
  const isWatching = emptySlots <= 0 || me.budget <= 0;
  const isOpener = auction.openerId === me.id;
  const waitingForOpener = !isResolved && !auction.openerActed && !isOpener;
  const openerTurnToOpen = !isResolved && !auction.openerActed && isOpener;
  const isLeader = !isResolved && auction.highBidderId === me.id;
  const wasOutbid =
    !isResolved &&
    (outbidFlash || (me.hasBidThisLot && !isLeader && !me.skippedThisLot));
  const timerEnabled = snapshot.settings.timerEnabled;
  const urgent = timerEnabled && secondsLeft <= 5 && snapshot.phase === 'bidding';
  const totalSlotsFilled = snapshot.players.reduce((acc, p) => acc + p.squad.length, 0);
  const totalSlotsNeeded = snapshot.players.length * snapshot.settings.slotsPerPlayer;
  const cardAdjStats = getAdjustedHeroStats(auction.currentHero);
  const highestStatVal = Math.max(...STAT_META.map((s) => cardAdjStats[s.key]));
  const selectedPlayer = selectedPlayerId
    ? snapshot.players.find((p) => p.id === selectedPlayerId) ?? null
    : null;
  const universeMeta = UNIVERSE_META[auction.currentHero.universe];
  const glowColor = UNIVERSE_GLOW[auction.currentHero.universe] ?? 'rgba(249, 115, 22, 0.28)';
  const heroEntry = getHeroImage(auction.currentHero.id, auction.currentHero.imageUrl);
  const showHeroImg = Boolean(heroEntry.card) && !heroImgFailed;

  const slotsCount = snapshot.settings.slotsPerPlayer;
  const squadColsClass =
    slotsCount > 5
      ? 'lg:grid-cols-10'
      : slotsCount === 5
      ? 'lg:grid-cols-5'
      : slotsCount === 4
      ? 'lg:grid-cols-4'
      : 'lg:grid-cols-3';

  return (
    <div
      className="relative z-30 flex min-h-[100dvh] w-full flex-col bg-[#0B0D12] text-[#F4F6FA] lg:h-[100dvh] lg:overflow-hidden"
      style={{
        backgroundImage:
          'linear-gradient(rgba(255,255,255,0.02) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.02) 1px, transparent 1px)',
        backgroundSize: '48px 48px',
      }}
    >
      {/* SLIM TOP AUCTION BAR ONLY (Liquid Glass) */}
      <header className="glass-nav relative z-20 flex h-12 w-full shrink-0 items-center justify-between gap-2 border-b border-white/10 px-3 lg:h-12 xl:h-14 xl:px-6">
        <div className="flex min-w-0 items-center gap-2 lg:gap-4">
          <div className="inline-flex h-8 items-center gap-2 rounded-[8px] border border-white/10 bg-[#0B0D12]/60 px-2">
            <span className="hidden text-[12px] font-semibold uppercase tracking-wider text-[#A3ABBA] sm:inline">
              Room
            </span>
            <span className="font-display text-[16px] leading-none tracking-wider tabular-nums text-[#F4F6FA] lg:text-[20px]">
              {snapshot.code}
            </span>
          </div>

          <div className="inline-flex items-baseline gap-1 whitespace-nowrap">
            <span className="text-[12px] font-semibold uppercase tracking-wider text-[#A3ABBA]">
              <span className="sm:hidden">Slots</span>
              <span className="hidden sm:inline">Slots filled</span>
            </span>
            <span className="font-display text-[16px] leading-none tabular-nums text-[#F4F6FA] lg:text-[20px]">
              {totalSlotsFilled} / {totalSlotsNeeded}
            </span>
          </div>

          <span className="hidden h-4 w-px bg-white/15 lg:inline-block" aria-hidden="true" />
          <span className="hidden truncate text-[12px] font-medium text-[#A3ABBA] lg:inline">
            {universeMeta?.label ?? auction.currentHero.universe}
          </span>
        </div>

        <div className="relative flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => updatePrefs({ muted: !prefs.muted })}
            aria-label={prefs.muted ? 'Unmute audio' : 'Mute audio'}
            className="inline-flex h-11 w-11 items-center justify-center rounded-[8px] border border-white/10 bg-transparent text-[#F4F6FA] transition hover:border-white/20 hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FFC53D]"
          >
            {prefs.muted ? (
              <VolumeX className="h-5 w-5 text-[#D62F35]" />
            ) : (
              <Volume2 className="h-5 w-5 text-[#F4F6FA]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen((o) => !o)}
            aria-label="Auction settings"
            aria-expanded={settingsOpen}
            className="inline-flex h-11 w-11 items-center justify-center rounded-[8px] border border-white/10 bg-transparent text-[#F4F6FA] transition hover:border-white/20 hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FFC53D]"
          >
            <SlidersHorizontal className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={onLeave}
            className="inline-flex h-11 items-center gap-1 rounded-[8px] border border-white/10 bg-transparent px-2 text-[12px] font-semibold text-[#F4F6FA] transition hover:border-white/20 hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FFC53D] sm:gap-1.5 sm:px-3 lg:px-4 lg:text-[14px]"
          >
            <LogOut className="h-4 w-4" />
            <span className="hidden sm:inline">Leave</span>
          </button>

          {settingsOpen && (
            <div className="glass-dialog absolute top-12 right-0 z-50 w-64 space-y-3 rounded-[12px] border border-white/15 p-4 text-[12px] shadow-[0_20px_56px_rgba(0,0,0,0.62)]">
              <div className="flex items-center justify-between font-semibold text-[#F4F6FA]">
                <span>Volume</span>
                <span className="tabular-nums text-[#FFC53D]">
                  {prefs.muted ? 'Muted' : `${Math.round(prefs.volume * 100)}%`}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={prefs.muted ? 0 : prefs.volume}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  updatePrefs({ volume: v, muted: v === 0 });
                }}
                aria-label="Sound volume"
                className="w-full accent-[#D62F35]"
              />
              <label className="flex min-h-[44px] cursor-pointer items-center justify-between font-semibold text-[#F4F6FA]">
                <span className="inline-flex items-center gap-2">
                  <Vibrate className="h-4 w-4 text-[#A3ABBA]" /> Haptics
                </span>
                <input
                  type="checkbox"
                  checked={prefs.haptics}
                  onChange={(e) => updatePrefs({ haptics: e.target.checked })}
                  className="h-5 w-5 accent-[#D62F35]"
                />
              </label>
              <label className="flex min-h-[44px] cursor-pointer items-center justify-between font-semibold text-[#F4F6FA]">
                <span className="inline-flex items-center gap-2">
                  <Zap className="h-4 w-4 text-[#A3ABBA]" /> Low Effects
                </span>
                <input
                  type="checkbox"
                  checked={prefs.lowEffects}
                  onChange={(e) => updatePrefs({ lowEffects: e.target.checked })}
                  className="h-5 w-5 accent-[#D62F35]"
                />
              </label>
            </div>
          )}
        </div>
      </header>

      {/* MAIN TACTICAL SPLIT CONSOLE */}
      <main className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:grid lg:grid-cols-[minmax(0,1fr)_416px] lg:gap-4 lg:p-4 lg:pt-2 xl:grid-cols-[minmax(0,1fr)_440px] xl:gap-6 xl:p-6 xl:pt-4">
        {/* Error banner (only when present) */}
        {error && (
          <div className="flex shrink-0 items-center gap-2 rounded-[8px] border border-[#D62F35]/60 bg-[#D62F35]/20 px-3 py-1.5 text-[12px] font-semibold text-[#F4F6FA] lg:col-span-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#D62F35]" />
            <span className="truncate">{error}</span>
          </div>
        )}

        {/* MOBILE: Compact horizontal swipe players rail */}
        <section
          aria-label="Players"
          className="flex shrink-0 gap-2 overflow-x-auto pb-0.5 lg:hidden"
        >
          {snapshot.players.map((p) => {
            const wonThisLot = Boolean(resolution && resolution.winnerId === p.id);
            const isPlayerOpener = !isResolved && auction.openerId === p.id;
            const leading = !isResolved && auction.highBidderId === p.id;
            const isYou = p.id === me.id;
            const pOutbid = isYou && wasOutbid;
            const stateLabel = wonThisLot
              ? 'WON'
              : leading
              ? 'LEAD'
              : isPlayerOpener && !auction.openerActed
              ? 'OPEN'
              : pOutbid
              ? 'OUTBID'
              : p.skippedThisLot
              ? 'OUT'
              : `${p.squad.length}/${slotsCount}`;
            const stateColor = wonThisLot
              ? 'text-[#22c55e]'
              : leading
              ? 'text-[#FFC53D]'
              : isPlayerOpener && !auction.openerActed
              ? 'text-[#2ec5d3]'
              : pOutbid
              ? 'text-[#D62F35]'
              : 'text-[#A3ABBA]';

            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedPlayerId(p.id)}
                className={`flex min-w-[98px] shrink-0 flex-col rounded-[8px] border bg-[#151922] px-2 py-1 text-left transition hover:border-white/30 ${
                  wonThisLot
                    ? 'border-[#22c55e]/60'
                    : isPlayerOpener && !auction.openerActed
                    ? 'border-[#2ec5d3]/60'
                    : isYou
                    ? 'border-white/20'
                    : 'border-white/10'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-1.5">
                  <span className="truncate text-[12px] font-semibold text-[#F4F6FA]">
                    {isYou ? 'You' : p.nickname}
                  </span>
                  <span className="font-display text-[16px] leading-none tabular-nums text-[#FFC53D]">
                    ${p.budget}
                  </span>
                </div>
                <div className="flex w-full items-center justify-between gap-1 text-[11px] font-semibold leading-tight tabular-nums">
                  <span className={stateColor}>{stateLabel}</span>
                  <span className="text-[#A3ABBA]">
                    {p.squad.length}/{slotsCount}
                  </span>
                </div>
              </button>
            );
          })}
        </section>

        {/* LEFT: 1. CHARACTER CARD -> 2. STATS CARD -> 3. YOUR SQUAD (12px gap) */}
        <section aria-label="Current Lot Hero" className="relative flex min-h-0 min-w-0 flex-1 flex-col gap-3">
          {/* Soft collection glow ONLY behind hero card */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-2 z-0 rounded-[16px] opacity-80 blur-[32px] lg:-inset-3 lg:blur-[44px]"
            style={{
              background: `radial-gradient(ellipse 72% 68% at 50% 44%, ${glowColor}, transparent 76%)`,
            }}
          />

          {/* 1. CHARACTER CARD (no stats, no TOTAL) */}
          <article
            className={`relative z-10 flex min-h-[260px] flex-1 flex-col overflow-hidden rounded-[16px] border border-white/10 bg-[#0B0D12] shadow-[0_20px_56px_rgba(0,0,0,0.62)] transition-all duration-700 ${
              resolution && resolution.kind !== 'unsold' && !prefs.lowEffects
                ? 'translate-x-4 -translate-y-2 scale-[0.97] opacity-85'
                : ''
            }`}
          >
            <div className="relative flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden bg-[#0B0D12]">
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
                  alt={`${auction.currentHero.name} artwork`}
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

              {/* Top meta chips (left) + CURRENT BID badge (top right, solid dark backing) */}
              <div className="absolute inset-x-2 top-2 z-30 flex items-start justify-between gap-2 lg:inset-x-4 lg:top-4">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex h-7 items-center rounded-[8px] border border-white/15 bg-[#0B0D12] px-2 text-[12px] font-semibold uppercase tracking-wider text-[#F4F6FA]">
                    {auction.currentHero.rarity}
                  </span>
                  <span className="inline-flex h-7 items-center rounded-[8px] border border-white/15 bg-[#0B0D12] px-2 text-[12px] font-semibold uppercase tracking-wider text-[#A3ABBA]">
                    {auction.currentHero.role}
                  </span>
                  {auction.currentHero.dailyModifier !== 0 && (
                    <span className="inline-flex h-7 items-center rounded-[8px] border border-white/15 bg-[#0B0D12] px-2 text-[12px] font-semibold tabular-nums text-[#F4F6FA]">
                      {auction.currentHero.dailyModifier > 0
                        ? `+${auction.currentHero.dailyModifier}`
                        : auction.currentHero.dailyModifier}{' '}
                      today
                    </span>
                  )}
                </div>

                {/* Top-right Bid on Card */}
                <div className="flex min-w-[104px] shrink-0 flex-col items-end rounded-[12px] border border-white/15 bg-[#0B0D12] px-3 py-1.5 text-right shadow-lg lg:min-w-[128px] lg:px-3.5 lg:py-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#A3ABBA] lg:text-[11px]">
                    CURRENT BID
                  </span>
                  {auction.currentBid > 0 ? (
                    <>
                      <span
                        key={auction.currentBid}
                        className="animate-price-pop font-display mt-0.5 text-[28px] leading-[0.95] tabular-nums text-[#FFC53D] lg:text-[36px]"
                      >
                        ${auction.currentBid}
                      </span>
                      {auction.highBidderName && (
                        <span className="mt-0.5 max-w-[128px] truncate text-[12px] font-semibold leading-tight text-[#F4F6FA]">
                          {auction.highBidderName}
                        </span>
                      )}
                      {wasOutbid && (
                        <span className="mt-0.5 text-[11px] font-bold uppercase tracking-wider text-[#D62F35]">
                          OUTBID
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="font-display mt-1 text-[20px] leading-none tracking-wide text-[#A3ABBA] lg:text-[24px]">
                      NO BIDS
                    </span>
                  )}
                </div>
              </div>

              {/* Hero Identity anchored bottom-left + Lot # bottom-right */}
              <div className="absolute inset-x-3 bottom-2 z-30 flex items-end justify-between gap-3 lg:inset-x-6 lg:bottom-3">
                <div className="min-w-0">
                  <h1 className="font-display text-[28px] leading-[0.92] tracking-wide text-[#F4F6FA] sm:text-[34px] lg:text-[40px] xl:text-[48px]">
                    {auction.currentHero.name}
                  </h1>
                  <p className="mt-0.5 truncate text-[12px] font-medium text-[#A3ABBA] lg:mt-1 lg:text-[14px]">
                    {auction.currentHero.alias} · {auction.currentHero.species} ·{' '}
                    {auction.currentHero.alignment}
                  </p>
                </div>

                <span className="font-display shrink-0 pb-0.5 text-[18px] leading-none tabular-nums text-[#A3ABBA] lg:text-[22px]">
                  #{String(auction.lotNumber).padStart(3, '0')}
                </span>
              </div>

              {/* Lot resolution stamp in lower third (never covers the face) */}
              {resolution && (
                <div className="pointer-events-none absolute inset-x-6 bottom-16 z-40 rounded-[12px] border border-white/25 bg-[#D62F35]/95 px-5 py-3 text-center shadow-[0_20px_56px_rgba(0,0,0,0.62)] lg:bottom-20">
                  <div className="font-display text-[36px] leading-none tracking-wider tabular-nums text-[#F4F6FA]">
                    {resolution.kind === 'sold'
                      ? `SOLD · $${resolution.price}`
                      : resolution.kind === 'forced'
                      ? 'ASSIGNED · $1'
                      : 'UNSOLD'}
                  </div>
                  {resolution.winnerName && (
                    <div className="mt-1 text-[12px] font-semibold uppercase tracking-wider text-[#FFC53D]">
                      to {resolution.winnerName}
                    </div>
                  )}
                </div>
              )}
            </div>
          </article>

          {/* 2. SEPARATE STATS CARD (12px gap below Character Card) */}
          <section
            aria-label="Character stats"
            className="relative z-10 flex shrink-0 flex-col gap-2 rounded-[16px] border border-white/10 bg-[#151922] px-3 py-2.5 lg:flex-row lg:items-center lg:gap-4 lg:px-4 lg:py-2.5"
          >
            {/* Large TOTAL */}
            <div className="flex shrink-0 items-baseline justify-between gap-2 border-b border-white/10 pb-1.5 lg:flex-col lg:items-start lg:justify-center lg:border-r lg:border-b-0 lg:pr-4 lg:pb-0">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#A3ABBA]">
                TOTAL
              </span>
              <span className="font-display text-[32px] leading-[0.9] tabular-nums text-[#F4F6FA] lg:text-[40px]">
                {auction.currentHero.dailyPower}
              </span>
            </div>

            {/* 6 Stats: 3x2 mobile, 1 row of 6 desktop */}
            <div className="grid flex-1 grid-cols-3 gap-2 lg:grid-cols-6 lg:gap-2.5">
              {STAT_META.map(({ key, label, color }) => {
                const val = cardAdjStats[key];
                const isHighest = val === highestStatVal;
                return (
                  <div
                    key={key}
                    className={`flex min-w-0 flex-col gap-1 rounded-[8px] px-1.5 py-1 ${
                      isHighest ? 'bg-white/[0.06] ring-1 ring-white/30' : ''
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-1">
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[#A3ABBA]">
                        <span>{label}</span>
                        {isHighest && (
                          <span className="rounded bg-white/15 px-1 text-[9px] font-bold text-[#F4F6FA]">
                            TOP
                          </span>
                        )}
                      </span>
                      <span className="font-display text-[20px] leading-none tabular-nums text-[#F4F6FA] xl:text-[24px]">
                        {val}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-[8px] bg-white/10">
                      <div
                        className="h-full rounded-[8px] transition-[width] duration-300 ease-out"
                        style={{
                          width: statsBarReady ? `${Math.max(4, Math.min(100, val))}%` : '0%',
                          backgroundColor: color,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* YOUR SQUAD directly below the card (same width; swipeable on mobile, 1 row on desktop) */}
          <section
            aria-label="Your Squad"
            className="relative z-10 flex shrink-0 flex-col gap-1 rounded-[12px] border border-white/10 bg-[#151922] p-2 lg:p-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-bold uppercase tracking-wider text-[#A3ABBA]">
                Your Squad
              </span>
              <span className="font-display text-[14px] leading-none tabular-nums text-[#F4F6FA]">
                {me.squad.length} / {slotsCount}
              </span>
            </div>

            <div className={`flex gap-1.5 overflow-x-auto pb-0.5 lg:grid lg:overflow-visible lg:pb-0 ${squadColsClass}`}>
              {Array.from({ length: Math.min(slotsCount, 10) }).map((_, idx) => {
                const slot = me.squad[idx];
                if (!slot) {
                  return (
                    <div
                      key={`open-${idx}`}
                      className="flex h-[64px] w-[78px] shrink-0 items-center justify-center rounded-[8px] border border-dashed border-white/15 bg-transparent text-[12px] font-semibold text-[#A3ABBA] lg:h-[60px] lg:w-auto xl:h-[70px]"
                    >
                      Open
                    </div>
                  );
                }
                return <SquadTile key={slot.hero.id} hero={slot.hero} price={slot.price} />;
              })}
            </div>
          </section>
        </section>

        {/* RIGHT: STACKED COMMAND RAIL (Desktop right column / Mobile bottom stack) */}
        <aside
          aria-label="Auction Command Rail"
          className="flex shrink-0 flex-col gap-2 overflow-visible lg:min-h-0 lg:overflow-hidden xl:gap-4"
        >
          {/* 2. UNIFIED GLASS BID & TIMER DOCK (bottom on desktop, top of rail on mobile) */}
          <section
            aria-label="Bidding Controls"
            className="glass-dock order-1 flex shrink-0 flex-col gap-2 rounded-[16px] border border-white/15 px-3 py-2 shadow-[0_8px_24px_rgba(0,0,0,0.42)] lg:order-2 lg:p-3.5"
          >
            <div className="grid grid-cols-[1fr_auto_auto] items-end gap-2 lg:gap-4">
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="text-[12px] font-semibold uppercase tracking-wider text-[#A3ABBA]">
                  {auction.currentBid === 0 ? 'Opening bid' : 'Current Bid'}
                </span>
                <span className="font-display text-[28px] leading-[0.95] tabular-nums text-[#FFC53D] lg:text-[40px]">
                  ${auction.currentBid === 0 ? 1 : auction.currentBid}
                </span>
              </div>

              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="text-[12px] font-semibold uppercase tracking-wider text-[#A3ABBA]">
                  {resolution ? 'Winner' : 'Leader'}
                </span>
                <span className="font-display max-w-[120px] truncate text-[16px] leading-none text-[#F4F6FA] lg:max-w-[140px] lg:text-[20px]">
                  {resolution ? (resolution.winnerName ?? 'Unsold') : (auction.highBidderName ?? '—')}
                </span>
                {wasOutbid && (
                  <span className="text-[12px] font-bold uppercase tracking-wider text-[#D62F35]">
                    Outbid
                  </span>
                )}
                {isLeader && (
                  <span className="text-[12px] font-bold uppercase tracking-wider text-[#FFC53D]">
                    Leading
                  </span>
                )}
              </div>

              <div className="flex flex-col items-end gap-0.5 text-right">
                <span className="text-[12px] font-semibold uppercase tracking-wider text-[#A3ABBA]">
                  Timer
                </span>
                <span
                  className={`font-display min-w-[52px] text-[36px] leading-[0.9] tabular-nums lg:min-w-[68px] lg:text-[48px] ${
                    urgent ? 'text-[#D62F35]' : timerEnabled ? 'text-[#F4F6FA]' : 'text-[#A3ABBA]'
                  }`}
                >
                  {timerEnabled ? `${String(secondsLeft).padStart(2, '0')}s` : '∞'}
                </span>
              </div>
            </div>

            {/* Linear timer bar */}
            {timerEnabled && (
              <div className="h-1.5 w-full overflow-hidden rounded-[8px] bg-white/10" aria-hidden="true">
                <div
                  className={`h-full rounded-[8px] transition-[width,background-color] duration-200 linear ${
                    urgent ? 'bg-[#D62F35]' : 'bg-[#F4F6FA]'
                  }`}
                  style={{ width: `${timerPct}%` }}
                />
              </div>
            )}

            {/* Opener turn banner */}
            {openerTurnToOpen && (
              <div className="rounded-[8px] border border-[#2ec5d3]/50 bg-[#2ec5d3]/12 px-3 py-1.5 text-center text-[13px] font-semibold text-[#2ec5d3]">
                Your turn: open the bidding!
                {(me.skipsLeft ?? 0) <= 0 && (
                  <span className="ml-1.5 text-[#FFC53D]">(0 skips left — must bid $1+)</span>
                )}
              </div>
            )}
            {waitingForOpener && (
              <div className="rounded-[8px] border border-white/15 bg-[#0B0D12]/80 px-3 py-1.5 text-center text-[13px] font-semibold text-[#A3ABBA]">
                Waiting for <span className="text-[#F4F6FA]">{auction.openerName}</span> to open
              </div>
            )}

            {/* Bid Actions */}
            {isResolved ? (
              <div className="flex min-h-[48px] items-center justify-center rounded-[12px] border border-white/15 bg-[#0B0D12]/80 px-3 text-[14px] font-semibold text-[#F4F6FA]">
                {resolution?.winnerName
                  ? `${resolution.winnerName} WON for $${resolution.price}`
                  : 'Lot closed — next hero incoming'}
              </div>
            ) : isWatching ? (
              <div className="flex min-h-[44px] items-center justify-center rounded-[12px] border border-white/10 bg-[#0B0D12]/60 px-3 text-[12px] font-semibold text-[#A3ABBA]">
                Squad full — spectating remaining lots
              </div>
            ) : isLeader ? (
              <div className="flex min-h-[48px] items-center justify-center rounded-[12px] border border-[#FFC53D]/40 bg-[#FFC53D]/10 px-4 text-[14px] font-semibold text-[#FFC53D]">
                You&apos;re leading at ${auction.currentBid}
              </div>
            ) : (
              <div className="space-y-2">
                {/* Fixed +$1, +$5, +$10 — additive only, never places a bid */}
                <div className="grid grid-cols-[1fr_1fr_1fr_auto] gap-1.5">
                  {[1, 5, 10].map((step) => {
                    const currentVal = Math.max(minValidBid, bidAmount);
                    const disabled =
                      snapshot.phase !== 'bidding' ||
                      waitingForOpener ||
                      me.skippedThisLot ||
                      maxBid < minValidBid ||
                      currentVal + step > maxBid ||
                      pendingAction !== null;
                    return (
                      <button
                        key={step}
                        type="button"
                        disabled={disabled}
                        onClick={() =>
                          setBidAmount((v) =>
                            Math.min(maxBid, Math.max(minValidBid, v) + step)
                          )
                        }
                        className="font-display min-h-[40px] rounded-[8px] border border-white/15 bg-[#0B0D12]/85 px-2 text-[16px] tracking-wider tabular-nums text-[#F4F6FA] transition hover:bg-white/10 active:scale-95 active:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FFC53D]"
                      >
                        +${step}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    disabled={
                      snapshot.phase !== 'bidding' ||
                      waitingForOpener ||
                      me.skippedThisLot ||
                      bidAmount <= minValidBid ||
                      pendingAction !== null
                    }
                    onClick={() => setBidAmount(minValidBid)}
                    className="min-h-[40px] rounded-[8px] border border-white/10 bg-transparent px-2.5 text-[12px] font-semibold text-[#A3ABBA] transition hover:border-white/20 hover:text-[#F4F6FA] active:scale-95 disabled:cursor-not-allowed disabled:opacity-35 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FFC53D]"
                  >
                    Reset
                  </button>
                </div>

                {/* Minus / Amount / Plus + Bid + Use skip / No thanks */}
                <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
                  <div className="flex min-w-0 flex-1 items-center rounded-[12px] border border-white/15 bg-[#0B0D12]">
                    <button
                      type="button"
                      aria-label="Decrease bid"
                      disabled={
                        snapshot.phase !== 'bidding' ||
                        waitingForOpener ||
                        me.skippedThisLot ||
                        bidAmount <= minValidBid ||
                        pendingAction !== null
                      }
                      onClick={() => setBidAmount((v) => Math.max(minValidBid, v - 1))}
                      className="font-display min-h-[44px] min-w-[36px] text-[20px] text-[#F4F6FA] transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40 sm:min-w-[44px]"
                    >
                      −
                    </button>
                    <div className="flex min-w-0 flex-1 items-center justify-center gap-0.5 px-0.5 sm:px-1">
                      <span className="text-[13px] font-semibold text-[#FFC53D]">$</span>
                      <input
                        type="number"
                        aria-label="Bid amount"
                        min={minValidBid}
                        max={Math.max(minValidBid, maxBid)}
                        disabled={
                          snapshot.phase !== 'bidding' ||
                          waitingForOpener ||
                          me.skippedThisLot ||
                          maxBid < minValidBid ||
                          pendingAction !== null
                        }
                        value={bidAmount}
                        onChange={(e) => {
                          const n = Math.round(Number(e.target.value));
                          if (Number.isFinite(n)) {
                            setBidAmount(n);
                          }
                        }}
                        onBlur={() =>
                          setBidAmount((v) => Math.max(minValidBid, Math.min(maxBid, v)))
                        }
                        className="font-display w-10 bg-transparent text-center text-[18px] tabular-nums text-[#F4F6FA] focus:outline-none disabled:opacity-50 sm:w-14 sm:text-[20px]"
                      />
                    </div>
                    <button
                      type="button"
                      aria-label="Increase bid"
                      disabled={
                        snapshot.phase !== 'bidding' ||
                        waitingForOpener ||
                        me.skippedThisLot ||
                        bidAmount >= maxBid ||
                        pendingAction !== null
                      }
                      onClick={() => setBidAmount((v) => Math.min(maxBid, v + 1))}
                      className="font-display min-h-[44px] min-w-[36px] text-[20px] text-[#F4F6FA] transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40 sm:min-w-[44px]"
                    >
                      +
                    </button>
                  </div>

                  {(() => {
                    const clampedAmount = Math.max(minValidBid, Math.min(maxBid, bidAmount));
                    const bidDisabled =
                      snapshot.phase !== 'bidding' ||
                      waitingForOpener ||
                      me.skippedThisLot ||
                      priceLockActive ||
                      maxBid < minValidBid ||
                      clampedAmount <= auction.currentBid ||
                      clampedAmount > maxBid ||
                      pendingAction !== null;
                    return (
                      <button
                        type="button"
                        disabled={bidDisabled}
                        onClick={() => {
                          const now = Date.now();
                          if (now - lastBidClickRef.current < 250) return;
                          lastBidClickRef.current = now;
                          onBid(clampedAmount);
                        }}
                        className="font-display inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1 rounded-[12px] border-0 bg-[#D62F35] px-3 text-[18px] tracking-wider tabular-nums text-[#F4F6FA] transition hover:brightness-110 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FFC53D] sm:min-w-[100px] sm:px-4 sm:text-[20px] lg:min-h-[48px]"
                      >
                        <span>{wasOutbid ? 'REBID' : 'BID'}</span>
                        <span className="text-[15px] sm:text-[16px]">${clampedAmount}</span>
                      </button>
                    );
                  })()}

                  {(() => {
                    const mySkips = me.skipsLeft ?? 0;
                    const skipDisabled =
                      snapshot.phase !== 'bidding' ||
                      waitingForOpener ||
                      me.skippedThisLot ||
                      (openerTurnToOpen && mySkips <= 0) ||
                      pendingAction !== null;
                    const skipLabel = me.skippedThisLot
                      ? 'Out'
                      : openerTurnToOpen
                      ? `Use skip (${mySkips} left)`
                      : 'No thanks';
                    return (
                      <button
                        type="button"
                        disabled={skipDisabled}
                        onClick={onSkip}
                        className="min-h-[44px] shrink-0 whitespace-nowrap rounded-[12px] border border-white/10 bg-transparent px-2 text-[12px] font-semibold text-[#A3ABBA] transition hover:border-white/20 hover:text-[#F4F6FA] disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FFC53D] sm:px-3 lg:min-h-[48px] lg:text-[13px]"
                      >
                        {skipLabel}
                      </button>
                    );
                  })()}
                </div>
              </div>
            )}

            {/* Dock footer — always show skips left */}
            <div className="flex items-center justify-between border-t border-white/10 pt-2 text-[12px]">
              <div className="inline-flex items-baseline gap-1.5">
                <span className="font-medium text-[#A3ABBA]">Budget</span>
                <span className="font-display text-[18px] leading-none tabular-nums text-[#FFC53D]">
                  ${me.budget}
                </span>
              </div>
              <div className="inline-flex items-baseline gap-1.5">
                <span className="font-medium text-[#A3ABBA]">Skips</span>
                <span className="font-display text-[18px] leading-none tabular-nums text-[#F4F6FA]">
                  {me.skipsLeft ?? 0}
                </span>
              </div>
              <div className="inline-flex items-baseline gap-1.5">
                <span className="font-medium text-[#A3ABBA]">Slots</span>
                <span className="font-display text-[18px] leading-none tabular-nums text-[#F4F6FA]">
                  {emptySlots}
                </span>
              </div>
              <div className="inline-flex items-baseline gap-1.5">
                <span className="font-medium text-[#A3ABBA]">Max</span>
                <span className="font-display text-[18px] leading-none tabular-nums text-[#F4F6FA]">
                  ${maxBid}
                </span>
              </div>
            </div>
          </section>

          {/* 1. COMPACT PLAYERS TABLE (Desktop top of right rail — solid #151922, internal scroll if > 6) */}
          <section
            aria-label="Players"
            className="order-2 hidden shrink-0 flex-col gap-1.5 rounded-[12px] border border-white/10 bg-[#151922] p-2 lg:order-1 lg:flex lg:min-h-0 lg:flex-1 xl:p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-bold uppercase tracking-wider text-[#A3ABBA]">
                Players ({snapshot.players.length})
              </span>
              <span className="text-[12px] font-bold uppercase tracking-wider text-[#A3ABBA]">
                Budget / Won
              </span>
            </div>

            <div
              className={`flex flex-col gap-1 ${
                snapshot.players.length > 6 ? 'max-h-[212px] overflow-y-auto pr-1' : ''
              }`}
            >
              {snapshot.players.map((p) => {
                const wonThisLot = Boolean(resolution && resolution.winnerId === p.id);
                const isPlayerOpener = !isResolved && auction.openerId === p.id;
                const leading = !isResolved && auction.highBidderId === p.id;
                const isYou = p.id === me.id;
                const pOutbid = isYou && wasOutbid;
                const stateLabel = wonThisLot
                  ? 'WON'
                  : leading
                  ? 'Leading'
                  : isPlayerOpener && !auction.openerActed
                  ? 'Opener'
                  : pOutbid
                  ? 'Outbid'
                  : p.skippedThisLot
                  ? 'Out'
                  : 'Active';
                const stateColor = wonThisLot
                  ? 'text-[#22c55e]'
                  : leading
                  ? 'text-[#FFC53D]'
                  : isPlayerOpener && !auction.openerActed
                  ? 'text-[#2ec5d3]'
                  : pOutbid
                  ? 'text-[#D62F35]'
                  : 'text-[#A3ABBA]';

                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPlayerId(p.id)}
                    className={`grid h-8 w-full shrink-0 grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-2.5 rounded-[8px] border bg-[#0B0D12] px-2 text-left transition hover:border-white/30 xl:h-9 ${
                      wonThisLot
                        ? 'border-[#22c55e]/60'
                        : isPlayerOpener && !auction.openerActed
                        ? 'border-[#2ec5d3]/60'
                        : isYou
                        ? 'border-white/20'
                        : 'border-white/10'
                    }`}
                  >
                    <span className="truncate text-[14px] font-semibold text-[#F4F6FA]">
                      {isYou ? `${p.nickname} (You)` : p.nickname}
                      {isPlayerOpener && (
                        <span className="ml-1.5 rounded bg-[#2ec5d3]/15 px-1 py-0.5 text-[10px] font-bold uppercase text-[#2ec5d3]">
                          Open
                        </span>
                      )}
                    </span>
                    <span className={`text-[12px] font-bold uppercase tracking-wider ${stateColor}`}>
                      {stateLabel}
                    </span>
                    <span className="font-display min-w-[36px] text-right text-[20px] leading-none tabular-nums text-[#FFC53D]">
                      ${p.budget}
                    </span>
                    <span className="font-display min-w-[28px] text-right text-[16px] leading-none tabular-nums text-[#A3ABBA]">
                      {p.squad.length}/{slotsCount}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

        </aside>
      </main>

      {/* Player Squad Modal (no stats, no other player's skip counts) */}
      {selectedPlayer && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setSelectedPlayerId(null)}
        >
          <div
            role="dialog"
            aria-label={`${selectedPlayer.nickname} squad`}
            className="w-full max-w-md rounded-[16px] border border-white/15 bg-[#151922] p-5 text-[#F4F6FA] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <h2 className="font-display text-[28px] leading-none">{selectedPlayer.nickname}</h2>
                <p className="mt-1 text-[12px] tabular-nums text-[#A3ABBA]">
                  Budget: <span className="text-[#FFC53D]">${selectedPlayer.budget}</span> ·{' '}
                  {selectedPlayer.squad.length}/{slotsCount} slots filled
                </p>
              </div>
              <button
                type="button"
                aria-label="Close squad modal"
                onClick={() => setSelectedPlayerId(null)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-[8px] border border-white/15 text-[#A3ABBA] hover:text-[#F4F6FA]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-3 max-h-64 space-y-2 overflow-y-auto">
              {selectedPlayer.squad.length === 0 ? (
                <div className="rounded-[10px] border border-dashed border-white/15 p-4 text-center text-[13px] text-[#A3ABBA]">
                  No heroes drafted yet.
                </div>
              ) : (
                selectedPlayer.squad.map((slot) => (
                  <div
                    key={slot.hero.id}
                    className="flex items-center justify-between gap-2 rounded-[10px] border border-white/10 bg-[#0B0D12] px-3 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <HeroThumb hero={slot.hero} size="sm" />
                      <div className="truncate text-[14px] font-semibold text-[#F4F6FA]">
                        {slot.hero.name}
                      </div>
                    </div>
                    <span className="font-display shrink-0 text-[18px] tabular-nums text-[#FFC53D]">
                      ${slot.price}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
