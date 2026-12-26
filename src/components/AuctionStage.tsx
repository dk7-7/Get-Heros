import { BidStatus, Budget, TurnBadge, chipSound } from './BidPanel';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Layers,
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
  IDLE_PASS_AFTER_MS,
  calculateMaxBid,
  getAdjustedHeroStats,
  getEmptySlots,
} from '../../shared/rules';
import { getHeroImage } from '../../shared/image-manifest';
import { UNIVERSE_META } from '../data/heroes';
import { BidAnimQueue } from '../utils/bidEffects';
import { sfx, useGamePreferences } from '../utils/sound';
import { ThemeToggleButton, useTheme } from '../utils/theme';
import { AuctionHeroCard, GeometricEmblem, isNeonRarity } from './AuctionHeroCard';
import { HeroThumb } from './HeroThumb';

interface AuctionStageProps {
  snapshot: RoomSnapshot;
  me: RoomPlayer;
  nowMs: number;
  clockOffset: number;
  error: string | null;
  onBid: (amount: number) => void;
  onSkip: () => void;
  onHostPass?: () => void;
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
  const neonRarity = isNeonRarity(hero.rarity) ? hero.rarity : null;

  useEffect(() => {
    setFailed(false);
  }, [hero.id, src]);

  return (
    <div
      data-rarity={hero.rarity}
      className={`relative flex h-[64px] w-[78px] shrink-0 flex-col items-center justify-center overflow-hidden rounded-[8px] border-2 border-[var(--border)] bg-[var(--surface-deep)] lg:h-[60px] lg:w-auto xl:h-[70px] ${
        neonRarity ? `squad-tile-neon-${neonRarity}` : ''
      }`}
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
      <span className="font-display absolute top-1 right-1 rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 text-[12px] leading-none tabular-nums text-[var(--money)]">
        ${price}
      </span>
      <div className="absolute inset-x-0 bottom-0 bg-[var(--surface)]/95 px-1 py-0.5 text-center">
        <span className="line-clamp-2 break-words text-[11px] font-bold leading-tight text-[var(--text)]">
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
  onHostPass,
  onLeave,
  pendingAction = null,
}: AuctionStageProps) {
  const auction = snapshot.auction;
  const { prefs, updatePrefs } = useGamePreferences();
  const { mode: themeMode, resolved: resolvedTheme, cycleMode: cycleTheme } = useTheme();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [outbidFlash, setOutbidFlash] = useState(false);
  const [bidAmount, setBidAmount] = useState(1);
  const [priceLockActive, setPriceLockActive] = useState(false);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [statsBarReady, setStatsBarReady] = useState(true);
  const [intensity, setIntensity] = useState<'crisp' | 'max'>(() => {
    if (typeof window === 'undefined') return 'max';
    return new URLSearchParams(window.location.search).get('intensity') === 'crisp'
      ? 'crisp'
      : 'max';
  });

  const prevLeaderRef = useRef<string | null>(null);
  const prevLotRef = useRef<number | null>(null);
  const prevBidRef = useRef<number>(0);
  const prevSecondRef = useRef<number | null>(null);
  const prevTurnKeyRef = useRef<string | null>(null);
  const prevResLotRef = useRef<number | null>(null);
  const lotForBidRef = useRef<number | null>(null);
  const bidForLockRef = useRef<number>(0);
  const lockTimerRef = useRef<number | null>(null);
  const lastBidClickRef = useRef<number>(0);

  const entranceQueueRef = useRef<BidAnimQueue>(new BidAnimQueue());
  const bidQueueRef = useRef<BidAnimQueue>(new BidAnimQueue());
  const soldQueueRef = useRef<BidAnimQueue>(new BidAnimQueue());

  const cardRef = useRef<HTMLElement | null>(null);
  const priceValRef = useRef<HTMLSpanElement | null>(null);
  const bidderNameRef = useRef<HTMLSpanElement | null>(null);
  const stampRef = useRef<HTMLDivElement | null>(null);
  const settingsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!settingsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSettingsOpen(false);
    };
    const onPointerDown = (e: PointerEvent) => {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setSettingsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, [settingsOpen]);

  useEffect(() => {
    if (!selectedPlayerId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedPlayerId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedPlayerId]);

  const isSimpleMotion = () =>
    prefs.lowEffects ||
    (typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  useEffect(() => {
    return () => {
      entranceQueueRef.current.cancelAll();
      bidQueueRef.current.cancelAll();
      soldQueueRef.current.cancelAll();
    };
  }, []);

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

  // Gentle sound & animation triggers (ease-out, under 300ms)
  useEffect(() => {
    if (!auction) return;
    const simple = isSimpleMotion();
    const queue = bidQueueRef.current;

    if (prevLotRef.current !== auction.lotNumber) {
      entranceQueueRef.current.cancelAll();
      queue.cancelAll();
      soldQueueRef.current.cancelAll();

      prevLotRef.current = auction.lotNumber;
      prevBidRef.current = auction.currentBid;
      prevLeaderRef.current = auction.highBidderId;
      setOutbidFlash(false);
      sfx.reveal(prefs);

      if (
        !simple &&
        typeof document !== 'undefined' &&
        !document.hidden &&
        cardRef.current &&
        typeof cardRef.current.animate === 'function'
      ) {
        try {
          const anim = cardRef.current.animate([{ opacity: 0.7 }, { opacity: 1 }], {
            duration: 300,
            easing: 'ease-out',
          });
          entranceQueueRef.current.trackAnim(anim);
        } catch {
          // Leave live card visible
        }
      }
      return;
    }

    if (auction.currentBid > prevBidRef.current) {
      queue.cancelAll();

      const wasOutbidNow =
        !me.skippedThisLot && prevLeaderRef.current === me.id && auction.highBidderId !== me.id;
      if (wasOutbidNow) {
        setOutbidFlash(true);
      } else if (auction.highBidderId === me.id) {
        setOutbidFlash(false);
      }
      sfx.bid(prefs);

      if (!simple) {
        if (priceValRef.current && typeof priceValRef.current.animate === 'function') {
          try {
            queue.trackAnim(
              priceValRef.current.animate(
                [
                  { transform: 'translate3d(0, 6px, 0)', opacity: 0 },
                  { transform: 'translate3d(0, 0, 0)', opacity: 1 },
                ],
                { duration: 250, easing: 'ease-out' }
              )
            );
          } catch {
            // ignore
          }
        }
        if (bidderNameRef.current && typeof bidderNameRef.current.animate === 'function') {
          try {
            queue.trackAnim(
              bidderNameRef.current.animate([{ opacity: 0 }, { opacity: 1 }], {
                duration: 250,
                easing: 'ease-out',
              })
            );
          } catch {
            // ignore
          }
        }
      }

      prevBidRef.current = auction.currentBid;
      prevLeaderRef.current = auction.highBidderId;
    }

    if (
      auction.lastResolution &&
      prevResLotRef.current !== auction.lastResolution.lotNumber
    ) {
      prevResLotRef.current = auction.lastResolution.lotNumber;
      const res = auction.lastResolution;
      if (res.kind !== 'unsold') {
        sfx.sold(prefs);
      }
      const sQueue = soldQueueRef.current;
      sQueue.cancelAll();

      if (!simple && stampRef.current && typeof stampRef.current.animate === 'function') {
        try {
          sQueue.trackAnim(
            stampRef.current.animate(
              [
                { transform: 'scale(1.05)', opacity: 0 },
                { transform: 'scale(1)', opacity: 1 },
              ],
              { duration: 300, easing: 'ease-out', fill: 'forwards' }
            )
          );
          sQueue.trackTimeout(() => {
            if (stampRef.current && typeof stampRef.current.animate === 'function') {
              try {
                sQueue.trackAnim(
                  stampRef.current.animate([{ opacity: 1 }, { opacity: 0 }], {
                    duration: 200,
                    easing: 'ease-out',
                    fill: 'forwards',
                  })
                );
              } catch {
                // ignore
              }
            }
          }, 1000);
        } catch {
          // ignore
        }
      }
    }
  }, [auction, me.id, me.skippedThisLot, prefs]);

  // Per-turn decision timer computation
  const inIntro = Boolean(
    snapshot.phase === 'bidding' &&
      auction?.introEndsAt != null &&
      nowMs + clockOffset < auction.introEndsAt
  );
  const turnTimerEnabled = Boolean(
    snapshot.settings.turnTimerEnabled && auction && auction.turnEndsAt != null
  );
  const turnRemainingMs =
    turnTimerEnabled && auction && auction.turnEndsAt != null
      ? inIntro
        ? auction.turnDurationMs
        : Math.max(0, auction.turnEndsAt - (nowMs + clockOffset))
      : 0;
  const turnSecondsLeft = Math.ceil(turnRemainingMs / 1000);
  const turnPct =
    turnTimerEnabled && auction && auction.turnDurationMs > 0
      ? Math.max(0, Math.min(100, (turnRemainingMs / auction.turnDurationMs) * 100))
      : 0;
  const isTurnActiveForMe = Boolean(
    snapshot.phase === 'bidding' && auction && auction.currentTurnPlayerId === me.id
  );
  const turnUrgent = Boolean(
    turnTimerEnabled &&
      snapshot.phase === 'bidding' &&
      turnSecondsLeft > 0 &&
      turnSecondsLeft <= 5
  );

  // Soft tick in last 5s for the active player only
  useEffect(() => {
    if (!turnTimerEnabled || !isTurnActiveForMe || !auction) {
      prevSecondRef.current = null;
      return;
    }
    if (prevSecondRef.current === turnSecondsLeft) return;
    prevSecondRef.current = turnSecondsLeft;
    if (turnSecondsLeft > 0 && turnSecondsLeft <= 5) {
      sfx.tick(prefs, true);
    }
  }, [turnTimerEnabled, turnSecondsLeft, isTurnActiveForMe, auction, prefs]);

  // Sound + vibration when it becomes your turn
  useEffect(() => {
    if (snapshot.phase !== 'bidding' || !auction) return;
    if (auction.currentTurnPlayerId !== me.id) return;
    const key = `${auction.lotNumber}:${auction.turnStartedAt}`;
    if (prevTurnKeyRef.current === key) return;
    prevTurnKeyRef.current = key;
    sfx.yourTurn(prefs);
  }, [snapshot.phase, auction?.lotNumber, auction?.currentTurnPlayerId, auction?.turnStartedAt, me.id, prefs]);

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
      const notMyTurn = auction.currentTurnPlayerId !== me.id;
      if (empty <= 0 || me.skippedThisLot || leader || notMyTurn) return;

      const floor = auction.currentBid + 1;
      const step = e.key === '1' ? 1 : e.key === '2' ? 5 : e.key === '3' ? 10 : 0;
      if (step && Math.max(floor, bidAmount) + step <= maxB) chipSound(prefs);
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
        if (pendingAction !== null) return;
        if (auction.currentBid === 0 && !auction.openerActed && (me.skipsLeft ?? 0) <= 0) return;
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
  const isMyTurn = !isResolved && auction.currentTurnPlayerId === me.id;
  const turnPlayer = auction.currentTurnPlayerId
    ? snapshot.players.find((p) => p.id === auction.currentTurnPlayerId) ?? null
    : null;
  const idleMs = Math.max(0, (nowMs + clockOffset) - auction.turnStartedAt);
  const canHostPass =
    !snapshot.settings.turnTimerEnabled &&
    !isResolved &&
    me.isHost &&
    Boolean(onHostPass && turnPlayer && !turnPlayer.isBot && turnPlayer.connected && idleMs >= IDLE_PASS_AFTER_MS);
  const isLeader = !isResolved && auction.highBidderId === me.id;
  const wasOutbid =
    !isResolved &&
    !me.skippedThisLot && !isLeader && (outbidFlash || me.hasBidThisLot);
  const totalSlotsFilled = snapshot.players.reduce((acc, p) => acc + p.squad.length, 0);
  const totalSlotsNeeded = snapshot.players.length * snapshot.settings.slotsPerPlayer;
  const cardAdjStats = getAdjustedHeroStats(auction.currentHero);
  const highestStatVal = Math.max(...STAT_META.map((s) => cardAdjStats[s.key]));
  const selectedPlayer = selectedPlayerId
    ? snapshot.players.find((p) => p.id === selectedPlayerId) ?? null
    : null;
  const universeMeta = UNIVERSE_META[auction.currentHero.universe];
  const glowColor = UNIVERSE_GLOW[auction.currentHero.universe] ?? 'rgba(249, 115, 22, 0.28)';

  const slotsCount = snapshot.settings.slotsPerPlayer;
  const won = resolution?.winnerId === me.id;
  const status = isResolved ? (resolution?.winnerName ? 'sold' : 'closed')
    : me.autoSkippedThisLot ? 'limit'
    : isWatching ? 'watch' : isLeader ? 'lead' : me.skippedThisLot ? 'out'
    : !isMyTurn ? 'wait' : wasOutbid ? 'outbid' : 'move';
  const isOpeningTurn = auction.currentBid === 0 && !auction.openerActed && isOpener && isMyTurn;
  const locked = snapshot.phase !== 'bidding' || !isMyTurn || me.skippedThisLot || pendingAction !== null;
  const controlsDisabled = locked || isLeader;
  const amount = Math.max(minValidBid, Math.min(maxBid, bidAmount));
  const skips = me.skipsLeft ?? 0;
  const autoActionLabel = isOpeningTurn
    ? skips <= 0
      ? 'Auto: Bid $1'
      : 'Auto: Skip'
    : 'Auto: No thanks';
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
      data-collection={auction.currentHero.universe}
      data-intensity={intensity}
      className="arcade-arena relative z-30 flex min-h-[100dvh] w-full flex-col lg:h-[100dvh] lg:overflow-hidden"
    >
      <div aria-hidden="true" className="arcade-pattern-layer pointer-events-none fixed inset-0 z-0" />
      {/* SLIM TOP AUCTION BAR */}
      <header className="relative z-20 flex h-12 w-full shrink-0 items-center justify-between gap-1.5 border-b-[3px] border-[var(--border)] bg-[var(--surface)] px-2 sm:gap-2 sm:px-3 lg:h-12 xl:h-14 xl:px-6">
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2 lg:gap-4">
          <div className="arcade-chip inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[8px] px-1.5 sm:gap-2 sm:px-2.5">
            <span className="hidden text-[12px] font-bold uppercase tracking-wider text-[var(--muted)] sm:inline">
              Room
            </span>
            <span className="font-display text-[14px] leading-none tracking-wider tabular-nums text-[var(--money)] sm:text-[16px] lg:text-[20px]">
              {snapshot.code}
            </span>
          </div>

          <div className="inline-flex shrink-0 items-baseline gap-1 whitespace-nowrap">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--muted)] sm:text-[12px]">
              <span className="hidden min-[400px]:inline sm:hidden">Slots</span>
              <span className="hidden sm:inline">Slots filled</span>
            </span>
            <span className="font-display text-[14px] leading-none tabular-nums text-[var(--text)] sm:text-[16px] lg:text-[20px]">
              <span className="sm:hidden">{totalSlotsFilled}/{totalSlotsNeeded}</span>
              <span className="hidden sm:inline">{totalSlotsFilled} / {totalSlotsNeeded}</span>
            </span>
          </div>

          <div
            aria-label={`Cards left: ${snapshot.deckRemaining}`}
            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap ${
              snapshot.deckRemaining <= 10 ? 'text-[var(--urgent)]' : 'text-[var(--muted)]'
            }`}
          >
            <Layers className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden text-[12px] font-bold uppercase tracking-wider sm:inline">
              CARDS LEFT
            </span>
            <span
              className={`font-display text-[14px] leading-none tabular-nums sm:text-[16px] lg:text-[20px] ${
                snapshot.deckRemaining <= 10 ? 'text-[var(--urgent)]' : 'text-[var(--text)]'
              }`}
            >
              {snapshot.deckRemaining}
            </span>
          </div>

          <span className="hidden h-4 w-px bg-[var(--border)]/30 lg:inline-block" aria-hidden="true" />
          <span className="hidden truncate rounded-[6px] border-2 border-[var(--border)] bg-[var(--surface-deep)] px-2 py-0.5 text-[12px] font-bold text-[var(--money)] lg:inline">
            {universeMeta?.label ?? auction.currentHero.universe}
          </span>
        </div>

        <div ref={settingsRef} className="relative flex shrink-0 items-center gap-1 sm:gap-1.5">
          <ThemeToggleButton mode={themeMode} resolved={resolvedTheme} onCycle={cycleTheme} />
          <button
            type="button"
            onClick={() => updatePrefs({ muted: !prefs.muted })}
            aria-label={prefs.muted ? 'Unmute audio' : 'Mute audio'}
            className="arcade-chip inline-flex h-11 w-11 items-center justify-center rounded-[8px] transition hover:bg-[var(--primary)] hover:text-[var(--primary-text)]"
          >
            {prefs.muted ? (
              <VolumeX className="h-5 w-5 text-[var(--urgent)]" />
            ) : (
              <Volume2 className="h-5 w-5 text-[var(--text)]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen((o) => !o)}
            aria-label="Auction settings"
            aria-expanded={settingsOpen}
            className="arcade-chip inline-flex h-11 w-11 items-center justify-center rounded-[8px] text-[var(--text)] transition hover:bg-[var(--primary)] hover:text-[var(--primary-text)]"
          >
            <SlidersHorizontal className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={onLeave}
            className="arcade-chip inline-flex h-11 items-center gap-1 rounded-[8px] px-2 text-[12px] font-bold text-[var(--text)] transition hover:bg-[var(--urgent)] hover:text-[var(--urgent-text)] sm:gap-1.5 sm:px-3 lg:px-4 lg:text-[14px]"
          >
            <LogOut className="h-4 w-4" />
            <span className="hidden sm:inline">Leave</span>
          </button>

          {settingsOpen && (
            <div className="arcade-panel absolute top-12 right-0 z-50 w-64 space-y-3 rounded-[12px] p-4 text-[12px]">
              <div className="flex items-center justify-between font-bold text-[var(--text)]">
                <span>Volume</span>
                <span className="tabular-nums text-[var(--money)]">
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
                className="w-full accent-[var(--bid)]"
              />
              <label className="flex min-h-[44px] cursor-pointer items-center justify-between font-bold text-[var(--text)]">
                <span className="inline-flex items-center gap-2">
                  <Vibrate className="h-4 w-4 text-[var(--muted)]" /> Haptics
                </span>
                <input
                  type="checkbox"
                  checked={prefs.haptics}
                  onChange={(e) => updatePrefs({ haptics: e.target.checked })}
                  className="h-5 w-5 accent-[var(--bid)]"
                />
              </label>
              <label className="flex min-h-[44px] cursor-pointer items-center justify-between font-bold text-[var(--text)]">
                <span className="inline-flex items-center gap-2">
                  <Zap className="h-4 w-4 text-[var(--muted)]" /> Low Effects
                </span>
                <input
                  type="checkbox"
                  checked={prefs.lowEffects}
                  onChange={(e) => updatePrefs({ lowEffects: e.target.checked })}
                  className="h-5 w-5 accent-[var(--bid)]"
                />
              </label>
              <div className="flex min-h-[44px] items-center justify-between gap-2 font-bold text-[var(--text)]">
                <span>Arcade Intensity</span>
                <div className="inline-flex rounded-[8px] border-2 border-[var(--border)] bg-[var(--surface-deep)] p-0.5 text-[12px]">
                  <button
                    type="button"
                    aria-pressed={intensity === 'crisp'}
                    onClick={() => setIntensity('crisp')}
                    className={`min-h-[44px] rounded-[6px] px-2.5 py-1 font-bold ${
                      intensity === 'crisp' ? 'bg-[var(--primary)] text-[var(--primary-text)]' : 'text-[var(--muted)]'
                    }`}
                  >
                    Crisp
                  </button>
                  <button
                    type="button"
                    aria-pressed={intensity === 'max'}
                    onClick={() => setIntensity('max')}
                    className={`min-h-[44px] rounded-[6px] px-2.5 py-1 font-bold ${
                      intensity === 'max' ? 'bg-[var(--bid)] text-[var(--bid-text)]' : 'text-[var(--muted)]'
                    }`}
                  >
                    Max
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* MAIN TACTICAL SPLIT CONSOLE */}
      <main className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-x-hidden p-1.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:grid lg:grid-cols-[minmax(0,1fr)_416px] lg:grid-rows-[minmax(0,1fr)] lg:gap-4 lg:overflow-hidden lg:p-4 lg:pt-2 xl:grid-cols-[minmax(0,1fr)_440px] xl:gap-5 xl:p-5 xl:pt-3">
        {/* Error banner (only when present) */}
        {error && (
          <div className="flex shrink-0 items-center gap-2 rounded-[8px] border-2 border-[var(--border)] bg-[var(--urgent)] px-3 py-1.5 text-[12px] font-bold text-[var(--urgent-text)] lg:col-span-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span className="truncate">{error}</span>
          </div>
        )}

        {/* MOBILE: Compact horizontal swipe players rail */}
        <section
          aria-label="Players"
          className="order-1 flex shrink-0 gap-2 overflow-x-auto pb-0.5 lg:hidden"
        >
          {snapshot.players.map((p) => {
            const wonThisLot = Boolean(resolution && resolution.winnerId === p.id);
            const isCurrentTurn = !isResolved && auction.currentTurnPlayerId === p.id;
            const isNextTurn = !isResolved && auction.nextTurnPlayerId === p.id;
            const leading = !isResolved && auction.highBidderId === p.id;
            const isYou = p.id === me.id;
            const isAway = !p.isBot && !p.connected;
            const pOutbid = isYou && wasOutbid;
            const stateLabel = wonThisLot
              ? 'WON'
              : isCurrentTurn
              ? turnTimerEnabled
                ? `${turnSecondsLeft}s`
                : 'TURN'
              : leading
              ? 'LEAD'
              : isNextTurn
              ? 'NEXT'
              : isAway
              ? 'Away'
              : pOutbid
              ? 'OUTBID'
              : p.skippedThisLot
              ? 'Out'
              : p.squad.length >= slotsCount ? 'Watch'
              : `${p.squad.length}/${slotsCount}`;
            const stateColor = wonThisLot
              ? 'text-[var(--lead)]'
              : isCurrentTurn
              ? turnUrgent
                ? 'text-[var(--urgent)]'
                : 'text-[var(--blue)]'
              : leading
              ? 'text-[var(--lead)]'
              : isNextTurn
              ? 'text-[var(--money)]'
              : isAway
              ? 'text-[var(--orange)]'
              : pOutbid
              ? 'text-[var(--urgent)]'
              : 'text-[var(--muted)]';

            return (
              <button
                key={p.id}
                type="button"
                data-player-id={p.id}
                data-turn-active={isCurrentTurn ? 'true' : undefined}
                onClick={() => setSelectedPlayerId(p.id)}
                className={`relative flex min-w-[98px] shrink-0 flex-col overflow-hidden rounded-[8px] border-2 bg-[var(--surface)] px-2 py-1 text-left transition ${
                  isCurrentTurn
                    ? 'border-[var(--blue)] ring-2 ring-[var(--blue)]/40'
                    : wonThisLot || leading
                    ? 'border-[var(--lead)]'
                    : 'border-[var(--border)]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-[8px] transition-opacity duration-250 ease-out"
                  style={{ backgroundColor: p.color, opacity: leading ? 0.16 : 0 }}
                />
                <div className="relative flex w-full items-center justify-between gap-1.5">
                  <span className="flex min-w-0 items-center gap-1 truncate text-[12px] font-bold text-[var(--text)]">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 shrink-0 rounded-full border border-[var(--border)]"
                      style={{ backgroundColor: p.color }}
                    />
                    <span className="truncate">{isYou ? 'You' : p.nickname}</span>
                    {isAway && (wonThisLot || leading) && (
                      <span className="ml-1 rounded bg-[var(--orange)] px-1 text-[10px] font-bold uppercase text-[var(--orange-text)]">
                        Away
                      </span>
                    )}
                  </span>
                  <span className="font-display text-[16px] leading-none tabular-nums text-[var(--money)]">
                    ${p.budget}
                  </span>
                </div>
                <div className="relative flex w-full items-center justify-between gap-1 text-[11px] font-bold leading-tight tabular-nums">
                  <span className={stateColor}>{stateLabel}</span>
                  <span className="text-[var(--muted)]">
                    {p.squad.length}/{slotsCount}
                  </span>
                </div>
              </button>
            );
          })}
        </section>

        {/* LEFT: 1. CHARACTER CARD -> 2. STATS CARD -> 3. YOUR SQUAD (contents on mobile for order 3,4,6) */}
        <section aria-label="Current Lot Hero" className="contents lg:relative lg:flex lg:min-h-0 lg:min-w-0 lg:flex-1 lg:flex-col lg:gap-3">
          <AuctionHeroCard
            hero={auction.currentHero}
            lotNumber={auction.lotNumber}
            totalLots={auction.lotNumber + snapshot.deckRemaining}
            currentBid={auction.currentBid}
            highBidderId={auction.highBidderId}
            highBidderName={auction.highBidderName}
            resolution={
              resolution
                ? {
                    kind: resolution.kind,
                    price: resolution.price,
                    winnerName: resolution.winnerName,
                  }
                : null
            }
            wasOutbid={wasOutbid}
            glowColor={glowColor}
            cardRef={cardRef}
            priceValRef={priceValRef}
            bidderNameRef={bidderNameRef}
            stampRef={stampRef}
            className="order-2 lg:order-none"
          />

          {/* 2. SEPARATE STATS CARD (under 110px compact on mobile, single row on desktop) */}
          <section
            aria-label="Character stats"
            className="arcade-panel order-3 relative z-10 flex shrink-0 flex-col gap-1 rounded-[14px] px-2 py-1.5 lg:order-none lg:flex-row lg:items-center lg:gap-4 lg:rounded-[16px] lg:px-4 lg:py-2.5"
          >
            {/* Large TOTAL */}
            <div className="flex shrink-0 items-baseline justify-between gap-2 rounded-[8px] border-2 border-[var(--border)] bg-[var(--surface-deep)] px-2.5 py-0.5 lg:flex-col lg:items-start lg:justify-center lg:rounded-[10px] lg:px-3 lg:py-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--muted)] lg:text-[11px]">
                TOTAL
              </span>
              <span className="font-display text-[22px] leading-[0.9] tabular-nums text-[var(--money)] lg:text-[40px]">
                {auction.currentHero.dailyPower}
              </span>
            </div>

            {/* 6 Stats: compact 3x2 mobile, 1 row of 6 desktop */}
            <div className="grid flex-1 grid-cols-3 gap-1 lg:grid-cols-6 lg:gap-2.5">
              {STAT_META.map(({ key, label, color }) => {
                const val = cardAdjStats[key];
                const isHighest = val === highestStatVal;
                return (
                  <div
                    key={key}
                    className={`flex min-w-0 flex-col gap-0.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface-deep)] px-1.5 py-0.5 lg:gap-1 lg:rounded-[10px] lg:border-2 lg:px-2 lg:py-1 ${
                      isHighest ? 'ring-2 ring-[var(--money)]' : ''
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-1">
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[var(--muted)] lg:text-[11px]">
                        <span>{label}</span>
                        {isHighest && (
                          <span className="rounded border border-[var(--border)] bg-[var(--primary)] px-1 text-[8px] font-bold text-[var(--primary-text)] lg:text-[9px]">
                            TOP
                          </span>
                        )}
                      </span>
                      <span className="font-display text-[16px] leading-none tabular-nums text-[var(--text)] lg:text-[20px] xl:text-[24px]">
                        {val}
                      </span>
                    </div>
                    <div className="h-1 w-full overflow-hidden rounded-[8px] border border-[var(--border)]/40 bg-[var(--surface)] lg:h-1.5">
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

          {/* YOUR SQUAD (6th on mobile below fold, 3rd in left column on desktop) */}
          <section
            aria-label="Your Squad"
            className="arcade-panel order-5 relative z-10 flex shrink-0 flex-col gap-1 rounded-[14px] p-2 lg:order-none lg:p-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-bold uppercase tracking-wider text-[var(--muted)]">
                Your Squad
              </span>
              <span className="font-display text-[14px] leading-none tabular-nums text-[var(--text)]">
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
                      data-squad-open
                      className="flex h-[64px] w-[78px] shrink-0 items-center justify-center rounded-[8px] border-2 border-dashed border-[var(--border)]/40 bg-[var(--surface-deep)] text-[12px] font-bold text-[var(--muted)] lg:h-[60px] lg:w-auto xl:h-[70px]"
                    >
                      Open
                    </div>
                  );
                }
                return (
                  <div key={slot.hero.id} data-squad-slot className="shrink-0 lg:w-auto">
                    <SquadTile hero={slot.hero} price={slot.price} />
                  </div>
                );
              })}
            </div>
          </section>
        </section>

        {/* RIGHT: STACKED COMMAND RAIL (Desktop right column / Mobile order 5 via contents) */}
        <aside
          aria-label="Auction Command Rail"
          className="contents lg:flex lg:min-h-0 lg:shrink-0 lg:flex-col lg:gap-2 lg:overflow-hidden xl:gap-4"
        >
          <section aria-label="Bidding Controls" className="glass-dock bid-panel relative order-4 shrink-0 overflow-hidden lg:order-2">
            {inIntro && (
              <div
                role="status"
                aria-live="polite"
                className="rounded-[8px] border-2 border-[var(--border)] bg-[var(--primary)] px-3 py-1.5 text-center font-display text-[16px] tracking-wide text-[var(--primary-text)]"
              >
                {auction.openerName} opens first
              </div>
            )}
            <div className="bid-head">
              <div className="bid-balance">
                <Budget value={me.budget} won={won} lowEffects={prefs.lowEffects} />
                <span>Max ${maxBid}</span>
              </div>
              <BidStatus state={status} maxBid={maxBid} />
              <TurnBadge
                isMyTurn={isMyTurn}
                turnPlayerName={auction.currentTurnPlayerName}
                nextPlayerName={auction.nextTurnPlayerName}
                isResolved={isResolved}
                winnerName={resolution?.winnerName ?? null}
                timerEnabled={turnTimerEnabled}
                seconds={turnSecondsLeft}
                percent={turnPct}
                urgent={turnUrgent}
                autoActionLabel={autoActionLabel}
              />
            </div>
            {canHostPass && (
              <button
                type="button"
                onClick={onHostPass}
                className="w-full rounded-[8px] border-2 border-[var(--border)] bg-[var(--orange)] px-3 py-1.5 text-[12px] font-bold text-[var(--orange-text)] transition hover:brightness-95"
              >
                Pass for them
              </button>
            )}
            {!isResolved && !isWatching && !me.skippedThisLot && (
              <>
                <div className="bid-chips">
                  {[1, 5, 10].map(step => (
                    <button key={step} type="button" disabled={controlsDisabled || maxBid < minValidBid || Math.max(minValidBid, bidAmount) + step > maxBid}
                      onClick={() => {
                        chipSound(prefs);
                        setBidAmount(v => Math.min(maxBid, Math.max(minValidBid, v) + step));
                      }}>
                      +${step}
                    </button>
                  ))}
                  <button type="button" aria-label="Reset bid" title="Reset bid" disabled={controlsDisabled || bidAmount <= minValidBid} onClick={() => setBidAmount(minValidBid)}>
                    <RotateCcw size={18} aria-hidden="true" />
                  </button>
                </div>
                <div className="bid-actions">
                  <div className="bid-step">
                    <button type="button" aria-label="Decrease bid" disabled={controlsDisabled || bidAmount <= minValidBid}
                      onClick={() => setBidAmount(v => Math.max(minValidBid, v - 1))}><Minus size={17} /></button>
                    <input type="number" aria-label="Bid amount" min={minValidBid} max={Math.max(minValidBid, maxBid)}
                      disabled={controlsDisabled || maxBid < minValidBid} value={bidAmount}
                      onChange={e => {
                        const n = Math.round(Number(e.target.value));
                        if (Number.isFinite(n)) setBidAmount(n);
                      }}
                      onBlur={() => setBidAmount(v => Math.max(minValidBid, Math.min(maxBid, v)))} />
                    <button type="button" aria-label="Increase bid" disabled={controlsDisabled || bidAmount >= maxBid}
                      onClick={() => setBidAmount(v => Math.min(maxBid, v + 1))}><Plus size={17} /></button>
                  </div>
                  <button type="button" className="bid-submit"
                    disabled={controlsDisabled || priceLockActive || maxBid < minValidBid || amount <= auction.currentBid || amount > maxBid}
                    onClick={() => {
                      const now = Date.now();
                      if (now - lastBidClickRef.current < 250) return;
                      lastBidClickRef.current = now;
                      onBid(amount);
                    }}>
                    {'BID $' + amount}
                  </button>
                  <button type="button" className="bid-pass" disabled={controlsDisabled || (isOpeningTurn && skips <= 0)}
                    onClick={onSkip} title={isOpeningTurn ? 'Uses one skip' : 'Pass for free'}>
                    {isOpeningTurn ? `Skip (${skips})` : 'No thanks'}
                  </button>
                </div>
              </>
            )}
            {!isResolved && !isWatching && !isLeader && me.skippedThisLot && (
              <div className="rounded-[8px] border-2 border-[var(--border)] bg-[var(--surface-deep)] px-3 py-2 text-center text-[13px] font-semibold text-[var(--muted)]">
                Waiting for next character
              </div>
            )}
          </section>

          {/* 1. COMPACT PLAYERS TABLE */}
          <section
            aria-label="Players"
            className="arcade-panel order-2 hidden shrink-0 flex-col gap-1.5 rounded-[16px] p-2 lg:order-1 lg:flex lg:min-h-0 lg:flex-1 xl:p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-bold uppercase tracking-wider text-[var(--muted)]">
                Players ({snapshot.players.length})
              </span>
              <span className="text-[12px] font-bold uppercase tracking-wider text-[var(--muted)]">
                Budget / Won
              </span>
            </div>

            <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto pr-1">
              {snapshot.players.map((p) => {
                const wonThisLot = Boolean(resolution && resolution.winnerId === p.id);
                const isPlayerOpener = !isResolved && auction.openerId === p.id;
                const isCurrentTurn = !isResolved && auction.currentTurnPlayerId === p.id;
                const isNextTurn = !isResolved && auction.nextTurnPlayerId === p.id;
                const leading = !isResolved && auction.highBidderId === p.id;
                const isYou = p.id === me.id;
                const isAway = !p.isBot && !p.connected;
                const pOutbid = isYou && wasOutbid;
                const stateLabel = wonThisLot
                  ? 'WON'
                  : isCurrentTurn
                  ? turnTimerEnabled
                    ? `${turnSecondsLeft}s`
                    : 'Turn'
                  : leading
                  ? 'Leading'
                  : isNextTurn
                  ? 'Next'
                  : isAway
                  ? 'Away'
                  : pOutbid
                  ? 'Outbid'
                  : p.skippedThisLot
                  ? 'Out'
                  : p.squad.length >= slotsCount ? 'Watch'
                  : 'Active';
                const stateColor = wonThisLot
                  ? 'text-[var(--lead)]'
                  : isCurrentTurn
                  ? turnUrgent
                    ? 'text-[var(--urgent)]'
                    : 'text-[var(--blue)]'
                  : leading
                  ? 'text-[var(--lead)]'
                  : isNextTurn
                  ? 'text-[var(--money)]'
                  : isAway
                  ? 'text-[var(--orange)]'
                  : pOutbid
                  ? 'text-[var(--urgent)]'
                  : 'text-[var(--muted)]';

                return (
                  <button
                    key={p.id}
                    type="button"
                    data-player-id={p.id}
                    data-turn-active={isCurrentTurn ? 'true' : undefined}
                    onClick={() => setSelectedPlayerId(p.id)}
                    className={`relative grid h-8 w-full shrink-0 grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-2.5 overflow-hidden rounded-[8px] border-2 bg-[var(--surface-deep)] px-2 text-left transition xl:h-9 ${
                      isCurrentTurn
                        ? 'border-[var(--blue)] ring-2 ring-[var(--blue)]/40'
                        : wonThisLot || leading
                        ? 'border-[var(--lead)]'
                        : 'border-[var(--border)]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 rounded-[8px] transition-opacity duration-250 ease-out"
                      style={{ backgroundColor: p.color, opacity: isCurrentTurn || leading ? 0.16 : 0 }}
                    />
                    <span className="relative flex min-w-0 items-center gap-1.5 truncate text-[14px] font-bold text-[var(--text)]">
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 shrink-0 rounded-full border border-[var(--border)]"
                        style={{ backgroundColor: p.color }}
                      />
                      <span className="truncate">{isYou ? `${p.nickname} (You)` : p.nickname}</span>
                      {isCurrentTurn && (
                        <span className="rounded bg-[var(--blue)] px-1 py-0.5 text-[10px] font-bold uppercase text-[var(--blue-text)]">
                          Turn
                        </span>
                      )}
                      {isNextTurn && !isCurrentTurn && (
                        <span className="rounded border border-[var(--border)] bg-[var(--surface)] px-1 py-0.5 text-[10px] font-bold uppercase text-[var(--money)]">
                          Next
                        </span>
                      )}
                      {isPlayerOpener && !isCurrentTurn && (
                        <span className="rounded border border-[var(--border)] bg-[var(--surface)] px-1 py-0.5 text-[10px] font-bold uppercase text-[var(--muted)]">
                          Open
                        </span>
                      )}
                      {isAway && (wonThisLot || leading) && (
                        <span className="rounded bg-[var(--orange)] px-1 py-0.5 text-[10px] font-bold uppercase text-[var(--orange-text)]">
                          Away
                        </span>
                      )}
                    </span>
                    <span className={`relative text-[12px] font-bold uppercase tracking-wider ${stateColor}`}>
                      {stateLabel}
                    </span>
                    <span className="font-display relative min-w-[36px] text-right text-[20px] leading-none tabular-nums text-[var(--money)]">
                      ${p.budget}
                    </span>
                    <span className="font-display relative min-w-[28px] text-right text-[16px] leading-none tabular-nums text-[var(--muted)]">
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
            aria-modal="true"
            aria-label={`${selectedPlayer.nickname} squad`}
            className="arcade-panel w-full max-w-md rounded-[16px] p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b-2 border-[var(--border)] pb-3">
              <div>
                <h2 className="font-display text-[28px] leading-none text-[var(--text)]">{selectedPlayer.nickname}</h2>
                <p className="mt-1 text-[12px] tabular-nums text-[var(--muted)]">
                  Budget: <span className="font-bold text-[var(--money)]">${selectedPlayer.budget}</span> ·{' '}
                  {selectedPlayer.squad.length}/{slotsCount} slots filled
                </p>
              </div>
              <button
                type="button"
                aria-label="Close squad modal"
                onClick={() => setSelectedPlayerId(null)}
                className="arcade-chip inline-flex h-11 w-11 min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] text-[var(--muted)] hover:text-[var(--text)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-3 max-h-64 space-y-2 overflow-y-auto">
              {selectedPlayer.squad.length === 0 ? (
                <div className="rounded-[10px] border-2 border-dashed border-[var(--border)] p-4 text-center text-[13px] text-[var(--muted)]">
                  No heroes drafted yet.
                </div>
              ) : (
                selectedPlayer.squad.map((slot) => (
                  <div
                    key={slot.hero.id}
                    className="flex items-center justify-between gap-2 rounded-[10px] border-2 border-[var(--border)] bg-[var(--surface-deep)] px-3 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <HeroThumb hero={slot.hero} size="sm" />
                      <div className="truncate text-[14px] font-bold text-[var(--text)]">
                        {slot.hero.name}
                      </div>
                    </div>
                    <span className="font-display shrink-0 text-[18px] tabular-nums text-[var(--money)]">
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
