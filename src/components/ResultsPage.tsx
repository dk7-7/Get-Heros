import { useEffect, useMemo, useState } from 'react';
import {
  Crown,
  Flame,
  Play,
  RotateCcw,
  Swords,
  TrendingUp,
  Trophy,
  Wallet,
} from 'lucide-react';
import type { BattleResults } from '../../shared/types';
import { getHeroImage } from '../../shared/image-manifest';
import { HeroThumb } from './HeroThumb';

interface ResultsPageProps {
  results: BattleResults;
  myPlayerId: string;
  isHost: boolean;
  onRematch: () => void;
  onEndGame: () => void;
  onBackToRooms: () => void;
  onWatchReplay: () => void;
}

type ResultsTab = 'overview' | 'squads' | 'matches';

function formatRecord(wins: number, draws: number, losses: number): string {
  return `${wins}-${draws}-${losses}`;
}

/** Intentional geometric card-back emblem for missing hero art. */
function HeroArtCard({
  hero,
}: {
  hero: BattleResults['standings'][number]['squad'][number]['hero'];
}) {
  const [failedId, setFailedId] = useState<string | null>(null);
  const entry = getHeroImage(hero.id, hero.imageUrl);
  const src = entry.card ?? entry.thumb;

  return (
    <div className="relative mx-auto flex h-56 w-full max-w-[240px] flex-col justify-end overflow-hidden rounded-[12px] border-2 border-[var(--border)] bg-[var(--surface-deep)] shadow-[var(--arcade-shadow-sm)]">
      {src && failedId !== hero.id ? (
        <img
          src={src}
          alt={hero.name}
          onError={() => setFailedId(hero.id)}
          className={`absolute inset-0 h-full w-full ${
            hero.universe === 'pokemon' ? 'object-contain p-3 pb-12' : 'object-cover object-top'
          }`}
        />
      ) : (
        <div
          className="absolute inset-0 flex items-center justify-center pb-12"
          style={{
            backgroundImage:
              'repeating-linear-gradient(45deg, rgba(128,128,128,0.08) 0, rgba(128,128,128,0.08) 2px, transparent 2px, transparent 10px)',
          }}
        >
          <svg width="72" height="72" viewBox="0 0 112 112" fill="none" aria-hidden="true">
            <circle cx="56" cy="56" r="48" stroke="var(--muted)" strokeOpacity="0.45" strokeWidth="2" />
            <polygon
              points="56,30 61,44 76,44 64,53 68,67 56,58 44,67 48,53 36,44 51,44"
              stroke="var(--text)"
              strokeWidth="2"
              fill="none"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: 'linear-gradient(180deg, transparent 40%, rgba(11,13,18,0.92) 100%)',
        }}
      />
      <div className="relative z-10 flex items-end justify-between gap-2 p-3">
        <div className="min-w-0">
          <div className="text-[12px] font-semibold uppercase tracking-wider text-[#FFC53D]">
            Best Hero
          </div>
          <div className="font-display truncate text-[28px] leading-none text-[#F4F6FA]">
            {hero.name}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className="text-[12px] font-semibold text-[#A3ABBA]">TOTAL</div>
          <div className="font-display text-[28px] leading-none tabular-nums text-[#F4F6FA]">
            {hero.dailyPower}
          </div>
        </div>
      </div>
    </div>
  );
}

export function ResultsPage({
  results,
  myPlayerId,
  isHost,
  onRematch,
  onEndGame,
  onBackToRooms,
  onWatchReplay,
}: ResultsPageProps) {
  const [activeTab, setActiveTab] = useState<ResultsTab>('overview');
  const [confirmEndOpen, setConfirmEndOpen] = useState(false);

  useEffect(() => {
    if (!confirmEndOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConfirmEndOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [confirmEndOpen]);

  const champions = useMemo(
    () => results.standings.filter((s) => s.rank === 1),
    [results.standings]
  );
  const primaryChamp = champions[0] ?? results.standings[0];
  const myStanding = useMemo(
    () => results.standings.find((s) => s.playerId === myPlayerId) ?? null,
    [results.standings, myPlayerId]
  );
  const champBestHero = useMemo(() => {
    if (!primaryChamp || primaryChamp.squad.length === 0) return null;
    return [...primaryChamp.squad].sort(
      (a, b) => b.hero.dailyPower - a.hero.dailyPower
    )[0].hero;
  }, [primaryChamp]);

  const podium = useMemo(() => {
    const top = results.standings.slice(0, 3);
    if (top.length === 2) return [top[1], top[0]];
    if (top.length >= 3) return [top[1], top[0], top[2]];
    return top;
  }, [results.standings]);

  const { mvp, bestBargain, biggestSpend } = results.highlights;

  return (
    <div className="mx-auto max-w-5xl space-y-4 px-4 py-5 text-[var(--text)]">
      {/* Winner Banner + Your Rank FIRST */}
      <section className="arcade-panel rounded-[16px] p-5 sm:p-6">
        <div className="grid items-center gap-6 md:grid-cols-[minmax(0,1fr)_240px]">
          <div className="text-center md:text-left">
            <div className="arcade-chip inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1 text-[12px] font-bold uppercase tracking-wider text-[var(--money)]">
              <Trophy className="h-3.5 w-3.5" />
              {champions.length > 1 ? 'Co-Champions' : 'Champion'} · {results.utcDate} ·{' '}
              {results.luckEnabled ? 'Luck On' : 'No Luck'}
            </div>

            <h1 className="font-display mt-3 text-[40px] leading-[0.95] tracking-wide text-[var(--text)] sm:text-[64px]">
              {champions.map((c) => c.nickname).join(' & ')}{' '}
              <span className="text-[var(--lead)]">
                {champions.length > 1 ? 'TIE' : 'WINS'}
              </span>
            </h1>

            {myStanding && (
              <div className="arcade-panel-deep mt-3 inline-flex flex-wrap items-center justify-center gap-3 rounded-[8px] px-3 py-2 text-[14px] tabular-nums md:justify-start">
                <span className="font-display text-[20px] leading-none text-[var(--money)]">
                  Your Rank #{myStanding.rank}
                </span>
                <span className="font-semibold text-[var(--muted)]">
                  {formatRecord(myStanding.wins, myStanding.draws, myStanding.losses)} ·{' '}
                  {myStanding.totalDailyPower} PWR
                </span>
              </div>
            )}

            <div className="mt-5 flex flex-wrap justify-center gap-2.5 md:justify-start">
              <button
                type="button"
                onClick={onWatchReplay}
                className="arcade-btn-neutral inline-flex min-h-[44px] items-center gap-2 rounded-[12px] px-4 text-[14px] font-bold transition"
              >
                <Play className="h-4 w-4" /> Replay Battle
              </button>

              {isHost ? (
                <button
                  type="button"
                  onClick={onRematch}
                  className="arcade-btn-primary inline-flex min-h-[44px] items-center gap-2 rounded-[12px] px-5 text-[14px] font-bold transition"
                >
                  <RotateCcw className="h-4 w-4" /> Play Again
                </button>
              ) : (
                <span className="arcade-chip inline-flex min-h-[44px] items-center rounded-[12px] px-4 text-[14px] font-semibold text-[var(--muted)]">
                  Waiting for host to play again
                </span>
              )}

              {isHost && (
                <button
                  type="button"
                  onClick={() => setConfirmEndOpen(true)}
                  className="inline-flex min-h-[44px] items-center rounded-[12px] border-2 border-[var(--border)] bg-[var(--urgent)] px-4 text-[14px] font-bold text-[var(--urgent-text)] transition hover:brightness-110"
                >
                  End Game
                </button>
              )}

              <button
                type="button"
                onClick={onBackToRooms}
                className="arcade-chip inline-flex min-h-[44px] items-center rounded-[12px] px-4 text-[14px] font-bold text-[var(--muted)] transition hover:text-[var(--text)]"
              >
                Back to Rooms
              </button>
            </div>

            {isHost && confirmEndOpen && (
              <div
                role="alertdialog"
                aria-label="Confirm end game"
                className="arcade-panel-deep mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[10px] border-[var(--urgent)] px-3.5 py-2.5 text-[14px]"
              >
                <span className="font-bold text-[var(--text)]">
                  End this room for all players?
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmEndOpen(false)}
                    className="arcade-btn-neutral min-h-[44px] rounded-[8px] px-3 text-[12px] font-bold"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={onEndGame}
                    className="min-h-[44px] rounded-[8px] border-2 border-[var(--border)] bg-[var(--urgent)] px-3 text-[12px] font-bold text-[var(--urgent-text)]"
                  >
                    Confirm End Game
                  </button>
                </div>
              </div>
            )}
          </div>

          {champBestHero && <HeroArtCard hero={champBestHero} />}
        </div>
      </section>

      {/* Clean Tabs: Overview | Squads | Matches */}
      <div
        role="tablist"
        aria-label="Results sections"
        className="arcade-panel flex gap-2 rounded-[12px] p-1"
      >
        {(
          [
            { id: 'overview', label: 'Overview' },
            { id: 'squads', label: `Squads (${results.standings.length})` },
            { id: 'matches', label: `Matches (${results.matches.length})` },
          ] as { id: ResultsTab; label: string }[]
        ).map((tab, idx, arr) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`panel-${tab.id}`}
              tabIndex={active ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(e) => {
                let nextIdx: number | null = null;
                if (e.key === 'ArrowRight') nextIdx = (idx + 1) % arr.length;
                else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + arr.length) % arr.length;
                else if (e.key === 'Home') nextIdx = 0;
                else if (e.key === 'End') nextIdx = arr.length - 1;
                if (nextIdx !== null) {
                  e.preventDefault();
                  const nextTab = arr[nextIdx].id;
                  setActiveTab(nextTab);
                  document.getElementById(`tab-${nextTab}`)?.focus();
                }
              }}
              className={`min-h-[44px] flex-1 rounded-[8px] px-3 text-[14px] font-bold transition ${
                active
                  ? 'arcade-btn-primary'
                  : 'text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB: OVERVIEW */}
      {activeTab === 'overview' && (
        <div
          id="panel-overview"
          role="tabpanel"
          aria-labelledby="tab-overview"
          className="space-y-4"
        >
          {/* Podium */}
          <div
            className={`grid gap-3 ${
              podium.length === 2 ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-3'
            }`}
          >
            {podium.map((s) => {
              const isFirst = s.rank === 1;
              const isMe = s.playerId === myPlayerId;
              return (
                <div
                  key={s.playerId}
                  className={`arcade-panel flex flex-col justify-between rounded-[12px] p-4 text-center ${
                    isFirst ? 'order-first ring-2 ring-[var(--money)] sm:order-none' : ''
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-center gap-1.5">
                      <Crown
                        className={`h-5 w-5 ${isFirst ? 'text-[var(--money)]' : 'text-[var(--muted)]'}`}
                      />
                      <span
                        className={`font-display text-[28px] leading-none tabular-nums ${
                          isFirst ? 'text-[var(--money)]' : 'text-[var(--text)]'
                        }`}
                      >
                        #{s.rank}
                      </span>
                    </div>
                    <div className="font-display mt-1 truncate text-[28px] leading-none text-[var(--text)]">
                      {s.nickname}
                      {isMe ? ' (You)' : ''}
                    </div>
                    <div className="mt-1.5 text-[12px] font-semibold tabular-nums text-[var(--muted)]">
                      {formatRecord(s.wins, s.draws, s.losses)} · {s.totalDailyPower} PWR
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Standings Table */}
          <div className="arcade-panel overflow-x-auto rounded-[16px] p-4">
            <table className="w-full text-left text-[14px] tabular-nums">
              <thead>
                <tr className="border-b-2 border-[var(--border)] text-[12px] uppercase tracking-wider text-[var(--muted)]">
                  <th className="pb-2 pr-3">Rank</th>
                  <th className="pb-2 pr-3">Player</th>
                  <th className="pb-2 pr-3">W-D-L</th>
                  <th className="pb-2 text-right">Power</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]/30">
                {results.standings.map((s) => {
                  const isMe = s.playerId === myPlayerId;
                  return (
                    <tr key={s.playerId} className={isMe ? 'bg-[var(--surface-deep)]' : ''}>
                      <td className="font-display py-2.5 pr-3 text-[20px] leading-none text-[var(--money)]">
                        #{s.rank}
                      </td>
                      <td className="py-2.5 pr-3 font-bold text-[var(--text)]">
                        {s.nickname}
                        {isMe ? ' (You)' : ''}
                      </td>
                      <td className="py-2.5 pr-3 text-[var(--muted)]">
                        {formatRecord(s.wins, s.draws, s.losses)}
                      </td>
                      <td className="py-2.5 text-right font-bold text-[var(--text)]">{s.totalDailyPower}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Highlights */}
          <div className="grid gap-3 md:grid-cols-3">
            {[
              { label: 'MVP Hero', icon: Flame, data: mvp },
              { label: 'Best Bargain', icon: TrendingUp, data: bestBargain },
              { label: 'Biggest Spend', icon: Wallet, data: biggestSpend },
            ].map(({ label, icon: Icon, data }) =>
              data ? (
                <div
                  key={label}
                  className="arcade-panel flex items-center gap-3 rounded-[12px] p-3.5"
                >
                  <HeroThumb hero={data.hero} size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="inline-flex items-center gap-1 text-[12px] font-bold uppercase tracking-wider text-[var(--muted)]">
                      <Icon className="h-3.5 w-3.5 text-[var(--money)]" /> {label}
                    </div>
                    <div className="font-display truncate text-[20px] leading-tight text-[var(--text)]">
                      {data.hero.name}
                    </div>
                    <div className="truncate text-[12px] font-semibold tabular-nums text-[var(--muted)]">
                      {data.ownerName} · ${data.price}
                    </div>
                  </div>
                  <div className="arcade-chip font-display shrink-0 rounded-[8px] px-2.5 py-1 text-[20px] leading-none tabular-nums text-[var(--money)]">
                    {data.metricLabel}
                  </div>
                </div>
              ) : null
            )}
          </div>
        </div>
      )}

      {/* TAB: SQUADS */}
      {activeTab === 'squads' && (
        <section
          id="panel-squads"
          role="tabpanel"
          aria-labelledby="tab-squads"
          className="arcade-panel space-y-3 rounded-[16px] p-4"
        >
          {results.standings.map((s) => {
            const isMe = s.playerId === myPlayerId;
            return (
              <div
                key={s.playerId}
                className={`arcade-panel-deep rounded-[12px] p-3.5 ${
                  isMe ? 'ring-2 ring-[var(--primary)]' : ''
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <span
                      className={`arcade-chip font-display flex h-9 w-9 items-center justify-center rounded-[8px] text-[20px] leading-none tabular-nums ${
                        s.rank === 1 ? 'text-[var(--money)]' : 'text-[var(--text)]'
                      }`}
                    >
                      #{s.rank}
                    </span>
                    <div>
                      <div className="font-display text-[20px] leading-none text-[var(--text)]">
                        {s.nickname}
                        {isMe && (
                          <span className="ml-2 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 font-sans text-[12px] font-bold text-[var(--text)]">
                            You
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[12px] font-semibold tabular-nums text-[var(--muted)]">
                        {formatRecord(s.wins, s.draws, s.losses)} · {s.totalDailyPower} PWR
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-5">
                  {s.squad.map((slot) => (
                    <div
                      key={slot.hero.id}
                      className="flex items-center gap-2 rounded-[8px] border-2 border-[var(--border)] bg-[var(--surface)] p-2"
                    >
                      <HeroThumb hero={slot.hero} size="sm" />
                      <div className="min-w-0">
                        <div className="truncate text-[12px] font-bold text-[var(--text)]">
                          {slot.hero.name}
                        </div>
                        <div className="text-[12px] font-semibold tabular-nums text-[var(--muted)]">
                          {slot.hero.dailyPower} PWR ·{' '}
                          <span className="text-[var(--money)]">${slot.price}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* TAB: MATCHES */}
      {activeTab === 'matches' && (
        <section
          id="panel-matches"
          role="tabpanel"
          aria-labelledby="tab-matches"
          className="arcade-panel rounded-[16px] p-4"
        >
          <div className="mb-3 flex items-center gap-2 text-[14px] font-bold text-[var(--text)]">
            <Swords className="h-4 w-4 text-[var(--muted)]" />
            <span>Match Breakdown ({results.matches.length})</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {results.matches.map((m) => (
              <div
                key={m.id}
                className="arcade-panel-deep flex flex-col gap-2 rounded-[10px] p-3 text-[12px] tabular-nums"
              >
                <div className="flex items-center justify-between gap-2 font-bold text-[var(--text)]">
                  <span className="flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className="inline-block h-2.5 w-2.5 rounded-full border border-[var(--border)]"
                      style={{ backgroundColor: m.playerAColor }}
                    />
                    <span>{m.playerAName}</span>{' '}
                    <span className="text-[var(--money)]">{m.pointsA}</span>
                    {' – '}
                    <span className="text-[var(--money)]">{m.pointsB}</span>{' '}
                    <span>{m.playerBName}</span>
                    <span
                      aria-hidden="true"
                      className="inline-block h-2.5 w-2.5 rounded-full border border-[var(--border)]"
                      style={{ backgroundColor: m.playerBColor }}
                    />
                  </span>
                  <span className="arcade-chip shrink-0 rounded-[8px] px-2 py-0.5 text-[12px] font-bold text-[var(--lead)]">
                    {m.isDraw ? 'Draw' : m.winnerName}
                  </span>
                </div>
                <div className="grid grid-cols-6 gap-1 text-center text-[11px] text-[var(--muted)]">
                  {m.statRows.map((row) => (
                    <div key={row.stat} className="rounded border border-[var(--border)] bg-[var(--surface)] px-1 py-1">
                      <div className="font-bold text-[var(--text)]">{row.label}</div>
                      <div>
                        {row.finalA}/{row.finalB}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
