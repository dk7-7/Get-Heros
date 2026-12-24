import { useEffect, useMemo, useRef, useState } from 'react';
import { FastForward, Sparkles, Swords } from 'lucide-react';
import type { BattleMatch, BattleResults, BattleStanding } from '../../shared/types';
import { sfx, useGamePreferences } from '../utils/sound';
import { HeroThumb } from './HeroThumb';

interface BattleSequenceProps {
  results: BattleResults;
  myPlayerId: string;
  onFinish: () => void;
}

const STAT_REVEAL_MS = 800;
const STAMP_HOLD_MS = 1400;

function pickFeaturedMatches(
  results: BattleResults,
  myPlayerId: string
): BattleMatch[] {
  const { matches } = results;
  if (matches.length <= 1) return matches;

  // For > 2 players, animate only your matches and the title decider.
  const picked: BattleMatch[] = [];
  const usedIds = new Set<string>();
  const decider = matches.find((m) => m.isTitleDecider);

  for (const m of matches) {
    if (m.id === decider?.id) continue;
    if (m.playerAId === myPlayerId || m.playerBId === myPlayerId) {
      picked.push(m);
      usedIds.add(m.id);
    }
  }

  if (decider && !usedIds.has(decider.id)) {
    picked.push(decider);
    usedIds.add(decider.id);
  }

  if (picked.length === 0) {
    return matches.slice(0, 3);
  }

  return picked;
}

function formatLuckDelta(delta: number): string {
  if (delta > 0) return `(+${delta})`;
  if (delta < 0) return `(${delta})`;
  return '(0)';
}

export function BattleSequence({ results, myPlayerId, onFinish }: BattleSequenceProps) {
  const { prefs } = useGamePreferences();
  const [matchIdx, setMatchIdx] = useState(0);
  // revealedCount: 0..6 (how many stat rows are revealed for current match)
  const [revealedCount, setRevealedCount] = useState(0);
  const [showStamp, setShowStamp] = useState(false);

  const finishedRef = useRef(false);
  const timersRef = useRef<number[]>([]);

  const featured = useMemo(
    () => pickFeaturedMatches(results, myPlayerId),
    [results, myPlayerId]
  );

  const standingMap = useMemo(() => {
    const map = new Map<string, BattleStanding>();
    for (const s of results.standings) map.set(s.playerId, s);
    return map;
  }, [results.standings]);

  const stopAllAndFinish = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    for (const t of timersRef.current) window.clearTimeout(t);
    timersRef.current = [];
    onFinish();
  };

  // Reduced motion -> skip straight to results with simple fade
  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      const id = window.setTimeout(stopAllAndFinish, 180);
      timersRef.current.push(id);
      return () => window.clearTimeout(id);
    }
  }, []);

  // Esc key skips to results immediately
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        stopAllAndFinish();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Sequence each match stat-by-stat (~0.8s per stat row), then slam winner stamp
  useEffect(() => {
    if (featured.length === 0) {
      stopAllAndFinish();
      return;
    }

    let cancelled = false;
    const clearAll = () => {
      for (const t of timersRef.current) window.clearTimeout(t);
      timersRef.current = [];
    };

    const runMatch = (idx: number) => {
      if (cancelled || finishedRef.current) return;
      if (idx >= featured.length) {
        stopAllAndFinish();
        return;
      }

      const match = featured[idx];
      const totalRows = match.statRows.length;
      setMatchIdx(idx);
      setRevealedCount(0);
      setShowStamp(false);

      for (let r = 1; r <= totalRows; r++) {
        const t = window.setTimeout(() => {
          if (cancelled || finishedRef.current) return;
          setRevealedCount(r);
          sfx.tick(prefs, r === totalRows);
        }, r * STAT_REVEAL_MS);
        timersRef.current.push(t);
      }

      const stampDelay = totalRows * STAT_REVEAL_MS + 250;
      const tStamp = window.setTimeout(() => {
        if (cancelled || finishedRef.current) return;
        setShowStamp(true);
        sfx.sold(prefs);
      }, stampDelay);
      timersRef.current.push(tStamp);

      const tNext = window.setTimeout(() => {
        if (cancelled || finishedRef.current) return;
        runMatch(idx + 1);
      }, stampDelay + STAMP_HOLD_MS);
      timersRef.current.push(tNext);
    };

    runMatch(0);

    return () => {
      cancelled = true;
      clearAll();
    };
  }, [featured]);

  const currentMatch = featured[matchIdx] ?? featured[0];
  if (!currentMatch) return null;

  const standingA = standingMap.get(currentMatch.playerAId);
  const standingB = standingMap.get(currentMatch.playerBId);

  const livePointsA = currentMatch.statRows
    .slice(0, revealedCount)
    .reduce((acc, row) => acc + (row.winner === 'A' ? 1 : 0), 0);
  const livePointsB = currentMatch.statRows
    .slice(0, revealedCount)
    .reduce((acc, row) => acc + (row.winner === 'B' ? 1 : 0), 0);

  const stampLabel = currentMatch.isDraw
    ? 'DRAW!'
    : `${(currentMatch.winnerName ?? 'WINNER').toUpperCase()} WINS!`;

  return (
    <div className="relative flex min-h-[calc(100dvh-68px)] items-center justify-center overflow-hidden bg-[#0B0D12] px-4 py-6 text-[#F4F6FA]">
      {/* Skip to results — always visible from frame 1 */}
      <div className="fixed right-4 top-20 z-50">
        <button
          type="button"
          onClick={stopAllAndFinish}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-[12px] border border-white/15 bg-[#151922]/90 px-4 text-[14px] font-semibold text-[#F4F6FA] backdrop-blur-md transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FFC53D]"
        >
          <FastForward className="h-4 w-4 text-[#FFC53D]" />
          <span>Skip to results</span>
          <span className="hidden rounded border border-white/15 px-1.5 py-0.5 text-[12px] text-[#A3ABBA] sm:inline">
            Esc
          </span>
        </button>
      </div>

      {/* One centred battle card */}
      <section
        aria-label="Final Battle"
        className="relative w-full max-w-2xl rounded-[16px] border border-white/12 bg-[#151922] p-5 shadow-2xl sm:p-6"
      >
        {/* Header: Title, match number, Luck on / No luck */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <Swords className="h-5 w-5 text-[#D62F35]" />
            <h1 className="font-display text-[28px] leading-none tracking-wide text-[#F4F6FA]">
              Final Battle
            </h1>
          </div>
          <div className="flex items-center gap-2 text-[12px] font-semibold">
            <span className="rounded-[8px] border border-white/10 bg-[#0B0D12] px-2.5 py-1 tabular-nums text-[#A3ABBA]">
              Match {matchIdx + 1} of {featured.length}
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-[8px] border px-2.5 py-1 ${
                results.luckEnabled
                  ? 'border-[#FFC53D]/40 bg-[#FFC53D]/10 text-[#FFC53D]'
                  : 'border-white/10 bg-[#0B0D12] text-[#A3ABBA]'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              {results.luckEnabled ? 'Luck on' : 'No luck'}
            </span>
          </div>
        </div>

        {/* Players + thumbnails + VS + live score in each player's colour */}
        <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 rounded-[12px] border border-white/10 bg-[#0B0D12] p-3.5">
          {/* Player A */}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className="font-display truncate text-[20px] leading-none sm:text-[24px]"
                style={{ color: currentMatch.playerAColor }}
              >
                {currentMatch.playerAName}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              {(standingA?.squad ?? []).slice(0, 5).map((slot) => (
                <HeroThumb key={slot.hero.id} hero={slot.hero} size="sm" />
              ))}
            </div>
          </div>

          {/* Live Score & VS */}
          <div className="flex flex-col items-center px-2 text-center">
            <span className="text-[12px] font-semibold uppercase tracking-wider text-[#A3ABBA]">
              VS
            </span>
            <div className="font-display mt-1 flex items-center gap-2 text-[40px] leading-none tabular-nums">
              <span style={{ color: currentMatch.playerAColor }}>{livePointsA}</span>
              <span className="text-[20px] text-[#A3ABBA]">–</span>
              <span style={{ color: currentMatch.playerBColor }}>{livePointsB}</span>
            </div>
          </div>

          {/* Player B */}
          <div className="min-w-0 text-right">
            <div className="flex items-center justify-end gap-2">
              <span
                className="font-display truncate text-[20px] leading-none sm:text-[24px]"
                style={{ color: currentMatch.playerBColor }}
              >
                {currentMatch.playerBName}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap justify-end gap-1">
              {(standingB?.squad ?? []).slice(0, 5).map((slot) => (
                <HeroThumb key={slot.hero.id} hero={slot.hero} size="sm" />
              ))}
            </div>
          </div>
        </div>

        {/* Six Stat Rows revealed one by one */}
        <div className="mt-4 space-y-2">
          {currentMatch.statRows.map((row, idx) => {
            const revealed = idx < revealedCount;
            const isCurrent = idx === revealedCount - 1;
            const aLost = revealed && row.winner === 'B';
            const bLost = revealed && row.winner === 'A';

            return (
              <div
                key={row.stat}
                className={`grid grid-cols-[minmax(0,1fr)_84px_minmax(0,1fr)] items-center rounded-[10px] border px-3 py-2.5 transition-all duration-200 ${
                  isCurrent
                    ? 'border-[#FFC53D]/60 bg-white/[0.06] ring-1 ring-[#FFC53D]/30'
                    : revealed
                    ? 'border-white/10 bg-[#0B0D12]'
                    : 'border-white/5 bg-[#0B0D12]/40 opacity-40'
                }`}
              >
                {/* Left Total */}
                <div
                  className={`font-display text-[20px] leading-none tabular-nums transition-opacity ${
                    !revealed
                      ? 'text-[#A3ABBA]'
                      : aLost
                      ? 'text-[#A3ABBA]/55'
                      : 'text-[#F4F6FA]'
                  }`}
                >
                  {revealed ? (
                    <span className="inline-flex items-baseline gap-1.5">
                      <span>{row.finalA}</span>
                      {results.luckEnabled && (
                        <span
                          className={`font-sans text-[12px] font-semibold ${
                            row.luckDeltaA >= 0 ? 'text-[#22c55e]' : 'text-[#ef4444]'
                          }`}
                        >
                          {formatLuckDelta(row.luckDeltaA)}
                        </span>
                      )}
                    </span>
                  ) : (
                    '—'
                  )}
                </div>

                {/* Stat Name */}
                <div className="text-center">
                  <span
                    className={`rounded-[6px] px-2 py-0.5 text-[12px] font-bold tracking-wider ${
                      isCurrent
                        ? 'bg-[#FFC53D]/20 text-[#FFC53D]'
                        : 'bg-white/5 text-[#A3ABBA]'
                    }`}
                  >
                    {row.label}
                  </span>
                </div>

                {/* Right Total */}
                <div
                  className={`font-display text-right text-[20px] leading-none tabular-nums transition-opacity ${
                    !revealed
                      ? 'text-[#A3ABBA]'
                      : bLost
                      ? 'text-[#A3ABBA]/55'
                      : 'text-[#F4F6FA]'
                  }`}
                >
                  {revealed ? (
                    <span className="inline-flex items-baseline justify-end gap-1.5">
                      {results.luckEnabled && (
                        <span
                          className={`font-sans text-[12px] font-semibold ${
                            row.luckDeltaB >= 0 ? 'text-[#22c55e]' : 'text-[#ef4444]'
                          }`}
                        >
                          {formatLuckDelta(row.luckDeltaB)}
                        </span>
                      )}
                      <span>{row.finalB}</span>
                    </span>
                  ) : (
                    '—'
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Winner / Draw Stamp */}
        {showStamp && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-[16px] bg-black/35">
            <div className="font-display -rotate-3 rounded-[12px] border-2 border-[#FFC53D] bg-[#0B0D12]/95 px-6 py-3 text-[40px] leading-none tracking-wider text-[#FFC53D] shadow-2xl sm:text-[52px]">
              {stampLabel}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
