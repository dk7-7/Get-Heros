import { useMemo, useState } from 'react';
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
    <div className="relative mx-auto flex h-56 w-full max-w-[240px] flex-col justify-end overflow-hidden rounded-[12px] border border-white/15 bg-[#0B0D12]">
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
              'repeating-linear-gradient(45deg, rgba(255,255,255,0.03) 0, rgba(255,255,255,0.03) 2px, transparent 2px, transparent 10px)',
          }}
        >
          <svg width="72" height="72" viewBox="0 0 112 112" fill="none" aria-hidden="true">
            <circle cx="56" cy="56" r="48" stroke="#A3ABBA" strokeOpacity="0.4" strokeWidth="2" />
            <polygon
              points="56,30 61,44 76,44 64,53 68,67 56,58 44,67 48,53 36,44 51,44"
              stroke="#F4F6FA"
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
    <div className="mx-auto max-w-5xl space-y-4 px-4 py-5 text-[#F4F6FA]">
      {/* Winner Banner + Your Rank FIRST */}
      <section className="rounded-[16px] border border-white/10 bg-[#151922] p-5 sm:p-6">
        <div className="grid items-center gap-6 md:grid-cols-[minmax(0,1fr)_240px]">
          <div className="text-center md:text-left">
            <div className="inline-flex items-center gap-1.5 rounded-[8px] border border-[#FFC53D]/40 bg-[#FFC53D]/10 px-3 py-1 text-[12px] font-semibold uppercase tracking-wider text-[#FFC53D]">
              <Trophy className="h-3.5 w-3.5" />
              {champions.length > 1 ? 'Co-Champions' : 'Champion'} · {results.utcDate} ·{' '}
              {results.luckEnabled ? 'Luck On' : 'No Luck'}
            </div>

            <h1 className="font-display mt-3 text-[40px] leading-[0.95] tracking-wide text-[#F4F6FA] sm:text-[64px]">
              {champions.map((c) => c.nickname).join(' & ')}{' '}
              <span className="text-[#FFC53D]">
                {champions.length > 1 ? 'TIE' : 'WINS'}
              </span>
            </h1>

            {myStanding && (
              <div className="mt-3 inline-flex flex-wrap items-center justify-center gap-3 rounded-[8px] border border-white/10 bg-[#0B0D12] px-3 py-2 text-[14px] tabular-nums md:justify-start">
                <span className="font-display text-[20px] leading-none text-[#FFC53D]">
                  Your Rank #{myStanding.rank}
                </span>
                <span className="text-[#A3ABBA]">
                  {formatRecord(myStanding.wins, myStanding.draws, myStanding.losses)} ·{' '}
                  {myStanding.totalDailyPower} PWR
                </span>
              </div>
            )}

            <div className="mt-5 flex flex-wrap justify-center gap-2.5 md:justify-start">
              <button
                type="button"
                onClick={onWatchReplay}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-[12px] border border-white/15 bg-[#0B0D12] px-4 text-[14px] font-semibold text-[#F4F6FA] transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FFC53D]"
              >
                <Play className="h-4 w-4" /> Replay Battle
              </button>

              {isHost ? (
                <button
                  type="button"
                  onClick={onRematch}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-[12px] bg-[#D62F35] px-5 text-[14px] font-semibold text-[#F4F6FA] transition hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FFC53D]"
                >
                  <RotateCcw className="h-4 w-4" /> Play Again
                </button>
              ) : (
                <span className="inline-flex min-h-[44px] items-center rounded-[12px] border border-white/10 bg-[#0B0D12] px-4 text-[14px] text-[#A3ABBA]">
                  Waiting for host to play again
                </span>
              )}

              {isHost && (
                <button
                  type="button"
                  onClick={() => setConfirmEndOpen(true)}
                  className="inline-flex min-h-[44px] items-center rounded-[12px] border border-[#D62F35]/50 bg-[#D62F35]/10 px-4 text-[14px] font-semibold text-[#F4F6FA] transition hover:bg-[#D62F35]/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FFC53D]"
                >
                  End Game
                </button>
              )}

              <button
                type="button"
                onClick={onBackToRooms}
                className="inline-flex min-h-[44px] items-center rounded-[12px] border border-white/10 bg-transparent px-4 text-[14px] font-semibold text-[#A3ABBA] transition hover:border-white/20 hover:text-[#F4F6FA] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FFC53D]"
              >
                Back to Rooms
              </button>
            </div>

            {isHost && confirmEndOpen && (
              <div
                role="alertdialog"
                aria-label="Confirm end game"
                className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[#D62F35]/60 bg-[#0B0D12] px-3.5 py-2.5 text-[14px]"
              >
                <span className="text-[#F4F6FA]">
                  End this room for all players?
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmEndOpen(false)}
                    className="min-h-[36px] rounded-[8px] border border-white/15 px-3 text-[12px] font-semibold text-[#A3ABBA] hover:text-[#F4F6FA]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={onEndGame}
                    className="min-h-[36px] rounded-[8px] bg-[#D62F35] px-3 text-[12px] font-semibold text-[#F4F6FA] hover:brightness-110"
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
        className="flex gap-2 rounded-[12px] border border-white/10 bg-[#151922] p-1"
      >
        {(
          [
            { id: 'overview', label: 'Overview' },
            { id: 'squads', label: `Squads (${results.standings.length})` },
            { id: 'matches', label: `Matches (${results.matches.length})` },
          ] as { id: ResultsTab; label: string }[]
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[44px] flex-1 rounded-[8px] px-3 text-[14px] font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FFC53D] ${
                active
                  ? 'bg-[#0B0D12] text-[#F4F6FA] ring-1 ring-white/20'
                  : 'text-[#A3ABBA] hover:text-[#F4F6FA]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-4">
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
                  className={`flex flex-col justify-between rounded-[12px] border bg-[#151922] p-4 text-center ${
                    isFirst
                      ? 'order-first border-[#FFC53D]/60 sm:order-none'
                      : isMe
                      ? 'border-white/25'
                      : 'border-white/10'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-center gap-1.5">
                      <Crown
                        className={`h-5 w-5 ${isFirst ? 'text-[#FFC53D]' : 'text-[#A3ABBA]'}`}
                      />
                      <span
                        className={`font-display text-[28px] leading-none tabular-nums ${
                          isFirst ? 'text-[#FFC53D]' : 'text-[#F4F6FA]'
                        }`}
                      >
                        #{s.rank}
                      </span>
                    </div>
                    <div className="font-display mt-1 truncate text-[28px] leading-none text-[#F4F6FA]">
                      {s.nickname}
                      {isMe ? ' (You)' : ''}
                    </div>
                    <div className="mt-1.5 text-[12px] tabular-nums text-[#A3ABBA]">
                      {formatRecord(s.wins, s.draws, s.losses)} · {s.totalDailyPower} PWR
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Standings Table */}
          <div className="overflow-x-auto rounded-[16px] border border-white/10 bg-[#151922] p-4">
            <table className="w-full text-left text-[14px] tabular-nums">
              <thead>
                <tr className="border-b border-white/10 text-[12px] uppercase tracking-wider text-[#A3ABBA]">
                  <th className="pb-2 pr-3">Rank</th>
                  <th className="pb-2 pr-3">Player</th>
                  <th className="pb-2 pr-3">W-D-L</th>
                  <th className="pb-2 text-right">Power</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {results.standings.map((s) => {
                  const isMe = s.playerId === myPlayerId;
                  return (
                    <tr key={s.playerId} className={isMe ? 'bg-white/[0.04]' : ''}>
                      <td className="font-display py-2.5 pr-3 text-[20px] leading-none text-[#FFC53D]">
                        #{s.rank}
                      </td>
                      <td className="py-2.5 pr-3 font-semibold text-[#F4F6FA]">
                        {s.nickname}
                        {isMe ? ' (You)' : ''}
                      </td>
                      <td className="py-2.5 pr-3 text-[#A3ABBA]">
                        {formatRecord(s.wins, s.draws, s.losses)}
                      </td>
                      <td className="py-2.5 text-right text-[#F4F6FA]">{s.totalDailyPower}</td>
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
                  className="flex items-center gap-3 rounded-[12px] border border-white/10 bg-[#151922] p-3.5"
                >
                  <HeroThumb hero={data.hero} size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="inline-flex items-center gap-1 text-[12px] font-semibold uppercase tracking-wider text-[#A3ABBA]">
                      <Icon className="h-3.5 w-3.5 text-[#FFC53D]" /> {label}
                    </div>
                    <div className="font-display truncate text-[20px] leading-tight text-[#F4F6FA]">
                      {data.hero.name}
                    </div>
                    <div className="truncate text-[12px] tabular-nums text-[#A3ABBA]">
                      {data.ownerName} · ${data.price}
                    </div>
                  </div>
                  <div className="font-display shrink-0 rounded-[8px] border border-white/10 bg-[#0B0D12] px-2.5 py-1 text-[20px] leading-none tabular-nums text-[#FFC53D]">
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
        <section className="space-y-3 rounded-[16px] border border-white/10 bg-[#151922] p-4">
          {results.standings.map((s) => {
            const isMe = s.playerId === myPlayerId;
            return (
              <div
                key={s.playerId}
                className={`rounded-[12px] border bg-[#0B0D12] p-3.5 ${
                  isMe ? 'border-white/30' : 'border-white/10'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <span
                      className={`font-display flex h-9 w-9 items-center justify-center rounded-[8px] border border-white/10 bg-[#151922] text-[20px] leading-none tabular-nums ${
                        s.rank === 1 ? 'text-[#FFC53D]' : 'text-[#F4F6FA]'
                      }`}
                    >
                      #{s.rank}
                    </span>
                    <div>
                      <div className="font-display text-[20px] leading-none text-[#F4F6FA]">
                        {s.nickname}
                        {isMe && (
                          <span className="ml-2 rounded-[8px] border border-white/20 px-1.5 py-0.5 font-sans text-[12px] font-semibold text-[#F4F6FA]">
                            You
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[12px] tabular-nums text-[#A3ABBA]">
                        {formatRecord(s.wins, s.draws, s.losses)} · {s.totalDailyPower} PWR
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-5">
                  {s.squad.map((slot) => (
                    <div
                      key={slot.hero.id}
                      className="flex items-center gap-2 rounded-[8px] border border-white/10 bg-[#151922] p-2"
                    >
                      <HeroThumb hero={slot.hero} size="sm" />
                      <div className="min-w-0">
                        <div className="truncate text-[12px] font-semibold text-[#F4F6FA]">
                          {slot.hero.name}
                        </div>
                        <div className="text-[12px] tabular-nums text-[#A3ABBA]">
                          {slot.hero.dailyPower} PWR ·{' '}
                          <span className="text-[#FFC53D]">${slot.price}</span>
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
        <section className="rounded-[16px] border border-white/10 bg-[#151922] p-4">
          <div className="mb-3 flex items-center gap-2 text-[14px] font-semibold text-[#F4F6FA]">
            <Swords className="h-4 w-4 text-[#A3ABBA]" />
            <span>Match Breakdown ({results.matches.length})</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {results.matches.map((m) => (
              <div
                key={m.id}
                className="flex flex-col gap-2 rounded-[10px] border border-white/10 bg-[#0B0D12] p-3 text-[12px] tabular-nums"
              >
                <div className="flex items-center justify-between gap-2 font-semibold text-[#F4F6FA]">
                  <span>
                    <span style={{ color: m.playerAColor }}>{m.playerAName}</span>{' '}
                    <span className="text-[#FFC53D]">{m.pointsA}</span>
                    {' – '}
                    <span className="text-[#FFC53D]">{m.pointsB}</span>{' '}
                    <span style={{ color: m.playerBColor }}>{m.playerBName}</span>
                  </span>
                  <span className="shrink-0 rounded-[8px] border border-[#FFC53D]/40 bg-[#FFC53D]/10 px-2 py-0.5 text-[12px] font-semibold text-[#FFC53D]">
                    {m.isDraw ? 'Draw' : m.winnerName}
                  </span>
                </div>
                <div className="grid grid-cols-6 gap-1 text-center text-[11px] text-[#A3ABBA]">
                  {m.statRows.map((row) => (
                    <div key={row.stat} className="rounded bg-[#151922] px-1 py-1">
                      <div className="font-bold text-[#F4F6FA]">{row.label}</div>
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
