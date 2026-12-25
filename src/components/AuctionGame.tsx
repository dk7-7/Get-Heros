import { io, type Socket } from 'socket.io-client';
import { useRef, useState, useCallback, useEffect } from 'react';
import { Gavel, Trophy, RotateCcw, Swords, Users } from 'lucide-react';
import {
  Hero,
  heroPowerRating,
  heroSuggestedPrice,
} from '../data/heroes';
import { HeroCard } from './HeroCard';
import { HeroThumb } from './HeroThumb';
import { calculateMaxBid } from '../../shared/rules';

interface Player {
  id: string;
  name: string;
  isHuman: boolean;
  budget: number;
  squad: { hero: Hero; price: number }[];
  color: string;
  passed: boolean;
}

interface MatchResult {
  a: string;
  b: string;
  scoreA: number;
  scoreB: number;
  winner: string;
  luckA: number;
  luckB: number;
}

const INITIAL_BUDGET = 20;
const MAX_SLOTS = 5;

function createPlayers(humanName: string): Player[] {
  return [
    { id: 'you', name: humanName || 'You', isHuman: true, budget: INITIAL_BUDGET, squad: [], color: '#38bdf8', passed: false },
    { id: 'nova', name: 'Nova', isHuman: false, budget: INITIAL_BUDGET, squad: [], color: '#FFC53D', passed: false },
    { id: 'zed', name: 'Zed', isHuman: false, budget: INITIAL_BUDGET, squad: [], color: '#D62F35', passed: false },
    { id: 'pix', name: 'Pix', isHuman: false, budget: INITIAL_BUDGET, squad: [], color: '#a855f7', passed: false },
  ];
}

function getMaxBid(p: Player): number {
  return calculateMaxBid(p, MAX_SLOTS);
}

interface AuctionGameProps {
  playerName: string;
  onWinCoins: (amount: number) => void;
}

export function AuctionGame({ playerName, onWinCoins }: AuctionGameProps) {
  const [phase, setPhase] = useState<'lobby' | 'drawing' | 'bidding' | 'sold' | 'battle'>('lobby');
  const [players, setPlayers] = useState<Player[]>(() => createPlayers(playerName));
  const socket = useRef<Socket | null>(null);
  const [key] = useState(() => Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join(''));
  const [game, setGame] = useState(0);
  const [drawError, setDrawError] = useState('');
  useEffect(() => {
    const client = io(import.meta.env.VITE_SOCKET_URL?.trim() || undefined, { autoConnect: false });
    socket.current = client;
    return () => { client.disconnect(); socket.current = null; };
  }, []);
  const [currentHero, setCurrentHero] = useState<Hero | null>(null);
  const [currentBid, setCurrentBid] = useState(0);
  const [highBidderId, setHighBidderId] = useState<string | null>(null);
  const [roundNum, setRoundNum] = useState(0);
  const [roomCode] = useState(() =>
    Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 24)]).join('')
  );
  const [log, setLog] = useState<string[]>([]);
  const [matches, setMatches] = useState<MatchResult[]>([]);
  const [standings, setStandings] = useState<{ player: Player; wins: number; rating: number }[]>([]);
  const [rewarded, setRewarded] = useState(false);

  const pushLog = useCallback((msg: string) => {
    setLog((prev) => [msg, ...prev].slice(0, 3));
  }, []);

  const allFullOrBroke = (ps: Player[]) =>
    ps.every((p) => p.squad.length >= MAX_SLOTS || p.budget <= 0);

  const runBattles = useCallback(
    (finalPlayers: Player[]) => {
      const results: MatchResult[] = [];
      const winsMap = new Map<string, number>();
      finalPlayers.forEach((p) => winsMap.set(p.id, 0));

      for (let i = 0; i < finalPlayers.length; i++) {
        for (let j = i + 1; j < finalPlayers.length; j++) {
          const pa = finalPlayers[i];
          const pb = finalPlayers[j];
          const baseA = pa.squad.reduce((acc, s) => acc + heroPowerRating(s.hero), 0);
          const baseB = pb.squad.reduce((acc, s) => acc + heroPowerRating(s.hero), 0);
          const luckA = Math.floor(Math.random() * 28) - 10;
          const luckB = Math.floor(Math.random() * 28) - 10;
          const scoreA = Math.max(1, baseA + luckA);
          const scoreB = Math.max(1, baseB + luckB);
          const winner = scoreA >= scoreB ? pa.name : pb.name;
          const winnerId = scoreA >= scoreB ? pa.id : pb.id;
          winsMap.set(winnerId, (winsMap.get(winnerId) ?? 0) + 1);
          results.push({ a: pa.name, b: pb.name, scoreA, scoreB, winner, luckA, luckB });
        }
      }

      const sorted = finalPlayers
        .map((p) => ({
          player: p,
          wins: winsMap.get(p.id) ?? 0,
          rating: p.squad.reduce((acc, s) => acc + heroPowerRating(s.hero), 0),
        }))
        .sort((x, y) => y.wins - x.wins || y.rating - x.rating);

      setMatches(results);
      setStandings(sorted);
      setPhase('battle');

      if (!rewarded) {
        const youRank = sorted.findIndex((s) => s.player.isHuman);
        const prize = youRank === 0 ? 150 : youRank === 1 ? 90 : 50;
        onWinCoins(prize);
        setRewarded(true);
      }
    },
    [onWinCoins, rewarded]
  );

  useEffect(() => {
    if (phase !== 'sold') return;
    const timer = window.setTimeout(() => {
      if (allFullOrBroke(players)) runBattles(players);
      else setPhase('drawing');
    }, highBidderId ? 1200 : 900);
    return () => window.clearTimeout(timer);
  }, [phase, players, highBidderId, runBattles]);

  useEffect(() => {
    if (phase !== 'drawing' || drawError) return;
    const client = socket.current!;
    if (!client.connected) client.connect();
    let active = true;
    client.timeout(6000).emit('solo:draw', { key, game, lot: roundNum + 1 },
      (err: Error | null, res: { error?: string; hero: Hero | null; lotNumber: number }) => {
        if (!active) return;
        if (err) {
          setDrawError('Could not reach the auction server.');
          return;
        }
        if (res.error) {
          setDrawError(res.error);
          return;
        }
        if (!res.hero) {
          runBattles(players);
          return;
        }
        setCurrentHero(res.hero);
        setCurrentBid(0);
        setHighBidderId(null);
        setRoundNum(res.lotNumber);
        setPlayers(prev => prev.map(p => ({ ...p, passed: p.squad.length >= MAX_SLOTS || p.budget <= 0 })));
        setPhase('bidding');
        pushLog('Lot opened: ' + res.hero.name);
      });
    return () => { active = false; };
  }, [phase, game, roundNum, key, drawError, players, pushLog, runBattles]);

  const startGame = () => {
    const fresh = createPlayers(playerName);
    setPlayers(fresh);
    setGame(n => n + 1);
    setLog([]);
    setRoundNum(0);
    setMatches([]);
    setStandings([]);
    setRewarded(false);
    setPhase('drawing');
  };

  const concludeLot = useCallback(
    (winnerId: string | null, price: number, hero: Hero) => {
      setPhase('sold');
      if (!winnerId || price <= 0) {
        pushLog(`No bids for ${hero.name}. Moving on.`);
        return;
      }
      const nextPlayers = players.map((p) =>
        p.id === winnerId
          ? {
              ...p,
              budget: p.budget - price,
              squad: [...p.squad, { hero, price }],
            }
          : p
      );
      const winner = players.find((p) => p.id === winnerId);
      setPlayers(nextPlayers);
      pushLog(`Sold ${hero.name} to ${winner?.name} for $${price}.`);
    },
    [players, pushLog]
  );

  // AI bidding reaction whenever bid state changes in bidding phase
  useEffect(() => {
    if (phase !== 'bidding' || !currentHero) return;
    const activeOthers = players.filter(
      (p) => !p.isHuman && !p.passed && p.id !== highBidderId && getMaxBid(p) > currentBid
    );
    const humanCanBid = (() => {
      const you = players.find((p) => p.isHuman)!;
      return !you.passed && getMaxBid(you) > currentBid && you.id !== highBidderId;
    })();

    if (activeOthers.length === 0 && !humanCanBid) {
      concludeLot(highBidderId, currentBid, currentHero);
      return;
    }

    if (activeOthers.length === 0) return;

    const timer = setTimeout(() => {
      const fair = heroSuggestedPrice(currentHero);
      const ai = activeOthers[Math.floor(Math.random() * activeOthers.length)];
      const maxWilling = Math.min(
        getMaxBid(ai),
        Math.max(1, fair + Math.floor(Math.random() * 3) - 1)
      );
      const nextBid = currentBid + 1;
      if (nextBid <= maxWilling && Math.random() < 0.72) {
        setCurrentBid(nextBid);
        setHighBidderId(ai.id);
        pushLog(`${ai.name} bids $${nextBid}`);
      } else {
        setPlayers((prev) => prev.map((p) => (p.id === ai.id ? { ...p, passed: true } : p)));
        pushLog(`${ai.name} passes`);
      }
    }, 650);

    return () => clearTimeout(timer);
  }, [phase, currentHero, players, currentBid, highBidderId, concludeLot, pushLog]);

  const you = players.find((p) => p.isHuman)!;
  const pricedOut = (p: Player) => phase === 'bidding' && p.id !== highBidderId &&
    !p.passed && p.squad.length < MAX_SLOTS && currentBid >= getMaxBid(p);
  const locked = phase !== 'bidding' || you.passed || you.id === highBidderId ||
    you.squad.length >= MAX_SLOTS || pricedOut(you);

  const placeHumanBid = (amount: number) => {
    if (locked || !currentHero) return;
    if (amount <= currentBid || amount > getMaxBid(you)) return;
    setCurrentBid(amount);
    setHighBidderId(you.id);
    setPlayers((prev) => prev.map((p) => (p.isHuman ? { ...p, passed: false } : p)));
    pushLog(`You bid $${amount}`);
  };

  const humanPass = () => {
    if (locked || !currentHero) return;
    const nextPlayers = players.map((p) => (p.isHuman ? { ...p, passed: true } : p));
    setPlayers(nextPlayers);
    pushLog(`${you.name} passes`);
  };

  if (phase === 'drawing') {
    return (
      <div className="p-12 text-center" role="status">
        {drawError || 'Drawing the next lot…'}
        {drawError && (
          <button
            type="button"
            className="ml-4 inline-flex min-h-[44px] items-center rounded-[12px] border-2 border-[var(--border)] bg-[var(--urgent)] px-4 font-bold text-[var(--urgent-text)]"
            onClick={() => {
            if (drawError.includes('expired')) {
              setGame(0);
              setPhase('lobby');
            }
            setDrawError('');
          }}>
            {drawError.includes('expired') ? 'Back to lobby' : 'Retry'}
          </button>
        )}
      </div>
    );
  }

  if (phase === 'lobby') {
    return (
      <div className="mx-auto max-w-3xl px-4 py-8">
        <div className="arcade-panel rounded-[16px] p-6 text-center sm:p-8">
          <div className="arcade-chip inline-flex min-h-[36px] items-center gap-2 rounded-[8px] px-3 font-display text-[16px] leading-none text-[var(--muted)] tabular-nums">
            <Users className="h-4 w-4" aria-hidden="true" />
            <span>ROOM {roomCode}</span>
          </div>
          <h1 className="font-display mt-4 text-[40px] leading-none text-[var(--text)]">
            SOLO VS BOTS
          </h1>
          <p className="mx-auto mt-2 max-w-lg text-[14px] text-[var(--muted)]">
            4 players · <span className="text-[var(--money)] tabular-nums">$20</span> budget · 5 hero
            slots each. Outbid Nova, Zed, and Pix across all nine collections, then battle in a
            round-robin showdown.
          </p>

          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {players.map((p) => (
              <div
                key={p.id}
                className="arcade-panel-deep rounded-[12px] p-4"
              >
                <div
                  className="mx-auto flex h-10 w-10 items-center justify-center rounded-full font-display text-[20px] leading-none text-[#0B0D12]"
                  style={{ backgroundColor: p.color }}
                >
                  {p.name[0].toUpperCase()}
                </div>
                <div className="mt-2 font-display text-[20px] leading-tight text-[var(--text)]">
                  {p.name}
                </div>
                <div className="text-[12px] text-[var(--muted)] tabular-nums">
                  {p.isHuman ? 'Human · $20' : 'AI Bot · $20'}
                </div>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={startGame}
            className="arcade-btn-primary mt-6 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[12px] px-8 text-[16px] font-bold transition"
          >
            <Gavel className="h-5 w-5" aria-hidden="true" />
            <span>Start Auction</span>
          </button>
        </div>
      </div>
    );
  }

  if (phase === 'battle') {
    const champion = standings[0];
    return (
      <div className="mx-auto max-w-4xl px-4 py-8">
        <div className="arcade-panel rounded-[16px] p-6 text-center">
          <div className="inline-flex min-h-[36px] items-center gap-2 rounded-[12px] border border-[var(--money)]/30 bg-[var(--surface-deep)] px-4 font-display text-[20px] leading-none text-[var(--money)]">
            <Trophy className="h-5 w-5" aria-hidden="true" />
            <span>CHAMPIONSHIP RESULTS</span>
          </div>
          <h1 className="font-display mt-3 text-[40px] leading-none text-[var(--money)] sm:text-[64px]">
            {champion?.player.name} WINS
          </h1>
          <p className="mt-1 text-[14px] text-[var(--muted)]">
            {champion?.player.isHuman
              ? 'Victory! Your squad took 1st place.'
              : 'Battle complete.'}
          </p>

          {/* Standings */}
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            {standings.map((s, idx) => (
              <div
                key={s.player.id}
                className={`rounded-[12px] border p-4 text-left ${
                  idx === 0
                    ? 'border-[var(--money)]/40 bg-[var(--surface-deep)]'
                    : 'border-[var(--border)] bg-[var(--surface-deep)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`font-display text-[20px] ${
                      idx === 0 ? 'text-[var(--money)]' : 'text-[var(--text)]'
                    }`}
                  >
                    #{idx + 1} {s.player.name}
                  </span>
                  <span className="rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[12px] font-semibold text-[var(--text)] tabular-nums">
                    {s.wins} W · {s.rating} PWR
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {s.player.squad.length === 0 ? (
                    <span className="text-[12px] text-[var(--muted)]">Empty squad</span>
                  ) : (
                    s.player.squad.map((slot) => (
                      <span
                        key={slot.hero.id}
                        className="inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] py-1 pr-2.5 pl-1 text-[12px] font-semibold text-[var(--text)] tabular-nums"
                      >
                        <HeroThumb hero={slot.hero} size="xs" />
                        <span>
                          {slot.hero.name} (${slot.price})
                        </span>
                      </span>
                    ))
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Match log */}
          <div className="mt-6 text-left">
            <h2 className="font-display flex items-center gap-2 text-[20px] text-[var(--text)]">
              <Swords className="h-5 w-5 text-[var(--muted)]" aria-hidden="true" />
              <span>Round-Robin Matchups</span>
            </h2>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {matches.map((m, i) => (
                <div
                  key={i}
                  className="flex min-h-[44px] items-center justify-between rounded-[12px] border border-[var(--border)] bg-[var(--surface-deep)] px-3 text-[12px] font-semibold text-[var(--text)] tabular-nums"
                >
                  <span>
                    {m.a} ({m.scoreA}) vs {m.b} ({m.scoreB})
                  </span>
                  <span className="rounded-[8px] bg-[var(--surface)] px-2.5 py-1 text-[var(--money)]">
                    {m.winner}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={startGame}
            className="arcade-btn-primary mt-6 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[12px] px-6 text-[16px] font-bold transition"
          >
            <RotateCcw className="h-5 w-5" aria-hidden="true" />
            <span>Play Again</span>
          </button>
        </div>
      </div>
    );
  }

  const highBidder = players.find((p) => p.id === highBidderId);

  return (
    <div className="mx-auto max-w-5xl px-4 py-6">
      {/* Player Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {players.map((p) => {
          const isLeader = p.id === highBidderId;
          return (
            <div
              key={p.id}
              className={`rounded-[12px] border p-3 transition-colors ${
                isLeader
                  ? 'border-[var(--money)] bg-[var(--surface)]'
                  : 'border-[var(--border)] bg-[var(--surface)]'
              } ${p.passed || pricedOut(p) ? 'opacity-55' : ''}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display truncate text-[20px] leading-none text-[var(--text)]">
                  {p.name}{p.squad.length >= MAX_SLOTS ? ' · Watch' : p.passed || pricedOut(p) ? ' · Out' : ''}
                </span>
                <span className="rounded-[8px] bg-[var(--surface-deep)] px-2 py-1 font-display text-[16px] leading-none text-[var(--money)] tabular-nums">
                  ${p.budget}
                </span>
              </div>
              <div className="mt-2 flex gap-1.5">
                {Array.from({ length: MAX_SLOTS }).map((_, idx) => {
                  const slot = p.squad[idx];
                  return (
                    <div
                      key={idx}
                      title={slot ? `${slot.hero.name} ($${slot.price})` : 'Empty slot'}
                      className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-[8px] border border-[var(--border)] bg-[var(--surface-deep)]"
                    >
                      {slot ? <HeroThumb hero={slot.hero} size="xs" /> : null}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Main Auction Block */}
      <div className="mt-6 grid gap-6 md:grid-cols-[320px_1fr]">
        <div className="relative">
          {currentHero && (
            <HeroCard hero={currentHero} variant="grid" priceTag={currentBid || undefined} />
          )}
          {phase === 'sold' && (
            <div className="animate-sold-stamp pointer-events-none absolute top-1/3 left-1/2 -translate-x-1/2 rounded-[12px] border border-[var(--money)] bg-[var(--surface)] px-5 py-2 font-display text-[40px] leading-none text-[var(--money)]">
              SOLD
            </div>
          )}
        </div>

        <div className="flex flex-col gap-4">
          <div className="arcade-panel rounded-[16px] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="arcade-chip rounded-[8px] px-3 py-1.5 font-display text-[16px] leading-none text-[var(--muted)] tabular-nums">
                LOT #{String(roundNum).padStart(3, '0')}
              </span>
              <div className="text-right">
                <div className="text-[12px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                  Current Bid
                </div>
                <div className="font-display text-[40px] leading-none text-[var(--money)] tabular-nums">
                  ${currentBid}
                </div>
              </div>
            </div>

            <div className="mt-3 rounded-[12px] border border-[var(--border)] bg-[var(--surface-deep)] px-3.5 py-2.5 text-[14px] text-[var(--text)]">
              {highBidder ? (
                <>
                  Leader:{' '}
                  <span className="font-semibold text-[var(--money)]">{highBidder.name}</span> at{' '}
                  <span className="font-semibold text-[var(--money)] tabular-nums">${currentBid}</span>
                </>
              ) : (
                <span className="text-[var(--muted)]">No bids yet — open the auction.</span>
              )}
            </div>

            {/* Bidding controls */}
            {pricedOut(you) && (
              <p role="status" className="mt-2 text-sm text-[var(--money)]">
                Price is above your max (${getMaxBid(you)}). Sitting this one out.
              </p>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              {[1, 2, 3].map((inc) => {
                const target = currentBid + inc;
                const disabled = locked || target > getMaxBid(you);
                const isPrimary = inc === 1;
                return (
                  <button
                    key={inc}
                    type="button"
                    disabled={disabled}
                    onClick={() => placeHumanBid(target)}
                    className={`inline-flex min-h-[48px] items-center justify-center rounded-[12px] px-5 text-[16px] font-bold tabular-nums transition disabled:cursor-not-allowed disabled:opacity-40 ${
                      isPrimary
                        ? 'arcade-btn-primary'
                        : 'arcade-btn-neutral'
                    }`}
                  >
                    +${inc} (${target})
                  </button>
                );
              })}

              <button
                type="button"
                disabled={locked}
                onClick={humanPass}
                className="arcade-btn-neutral ml-auto inline-flex min-h-[48px] items-center justify-center rounded-[12px] px-5 text-[14px] font-bold transition disabled:cursor-not-allowed disabled:opacity-40"
              >
                {you.passed ? 'Skipped' : 'Skip'}
              </button>
            </div>

            <p className="mt-3 text-[12px] text-[var(--muted)] tabular-nums">
              Budget: <strong className="text-[var(--money)]">${you.budget}</strong> · Slots left:{' '}
              <strong className="text-[var(--text)]">{MAX_SLOTS - you.squad.length}</strong>
              {currentHero && ` · Est. value: ~$${heroSuggestedPrice(currentHero)}`}
            </p>
          </div>

          {/* Live Auction Feed (max 3 lines) */}
          <div className="arcade-panel rounded-[16px] p-4">
            <h2 className="text-[12px] font-semibold uppercase tracking-wide text-[var(--muted)]">
              Auction Feed
            </h2>
            <ul className="mt-2 space-y-1 text-[14px]">
              {log.length === 0 ? (
                <li className="text-[var(--muted)]">Waiting for first bid...</li>
              ) : (
                log.slice(0, 3).map((entry, idx) => (
                  <li
                    key={`${entry}-${idx}`}
                    className={idx === 0 ? 'font-semibold text-[var(--text)]' : 'text-[var(--muted)]'}
                  >
                    {entry}
                  </li>
                ))
              )}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
