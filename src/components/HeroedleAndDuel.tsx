import { useState } from 'react';
import { HelpCircle, Swords, RotateCcw } from 'lucide-react';
import {
  HEROES,
  Hero,
  STAT_KEYS,
  UNIVERSE_META,
  heroPowerRating,
  pickRandomHero,
} from '../data/heroes';
import { HeroCard } from './HeroCard';
import { HeroThumb } from './HeroThumb';

export function HeroedleMode({ onWin }: { onWin: (coins: number) => void }) {
  const [target, setTarget] = useState<Hero>(() => pickRandomHero());
  const [query, setQuery] = useState('');
  const [guesses, setGuesses] = useState<Hero[]>([]);
  const [won, setWon] = useState(false);

  const suggestions = query.trim()
    ? HEROES.filter(
        (h) =>
          h.name.toLowerCase().includes(query.toLowerCase()) &&
          !guesses.some((g) => g.id === h.id)
      ).slice(0, 6)
    : [];

  const submitGuess = (hero: Hero) => {
    const next = [hero, ...guesses];
    setGuesses(next);
    setQuery('');
    if (hero.id === target.id) {
      setWon(true);
      onWin(60);
    }
  };

  const reset = () => {
    setTarget(pickRandomHero(new Set([target.id])));
    setGuesses([]);
    setQuery('');
    setWon(false);
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <div className="arcade-panel rounded-[16px] p-6 text-center">
        <h1 className="font-display flex items-center justify-center gap-2 text-[40px] leading-none text-[var(--text)]">
          <HelpCircle className="h-7 w-7 text-[var(--muted)]" aria-hidden="true" />
          <span>HEROEDLE</span>
        </h1>
        <p className="mt-2 text-[14px] text-[var(--muted)]">
          Guess the mystery hero across all 9 collections. Green means
          exact match. Portrait reveals only after you solve it.
        </p>

        {!won ? (
          <div className="relative mx-auto mt-5 max-w-md text-left">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Type a hero name (e.g. Hulk, Yoda, Gandalf)..."
              aria-label="Search hero name"
              className="arcade-input min-h-[44px] w-full rounded-[12px] px-4 text-[14px] font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            />
            {suggestions.length > 0 && (
              <ul className="mt-2 overflow-hidden rounded-[12px] border border-[var(--border)] bg-[var(--surface-deep)]">
                {suggestions.map((h) => (
                  <li key={h.id} className="border-b border-[var(--border)] last:border-b-0">
                    <button
                      type="button"
                      onClick={() => submitGuess(h)}
                      className="flex min-h-[44px] w-full items-center justify-between px-4 py-2 text-left text-[14px] font-semibold text-[var(--text)] transition-colors hover:bg-[var(--surface-deep)]"
                    >
                      <span>{h.name}</span>
                      <span className="text-[12px] text-[var(--muted)]">
                        {UNIVERSE_META[h.universe].label}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className="mt-5 flex flex-col items-center gap-4">
            <div className="font-display text-[28px] leading-none text-[var(--money)] tabular-nums">
              SOLVED: {target.name}
            </div>
            <div className="w-full max-w-[260px]">
              <HeroCard hero={target} variant="grid" compact />
            </div>
            <button
              type="button"
              onClick={reset}
              className="arcade-btn-primary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[12px] px-5 text-[14px] font-bold transition"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Next Mystery Hero</span>
            </button>
          </div>
        )}
      </div>

      {guesses.length > 0 && (
        <div className="mt-6 overflow-x-auto">
          <div className="min-w-[520px] space-y-2">
            <div className="grid grid-cols-5 gap-2 px-1 text-center text-[12px] font-semibold uppercase tracking-wide text-[var(--muted)]">
              <span>Hero</span>
              <span>Universe</span>
              <span>Alignment</span>
              <span>Role</span>
              <span>Rating</span>
            </div>
            {guesses.map((g) => {
              const rG = heroPowerRating(g);
              const rT = heroPowerRating(target);
              const arrow = rG === rT ? '=' : rG < rT ? '↑' : '↓';
              return (
                <div
                  key={g.id}
                  className="grid grid-cols-5 gap-2 text-center text-[12px] font-semibold"
                >
                  <div className="flex min-h-[44px] items-center gap-2 rounded-[12px] border border-[var(--border)] bg-[var(--surface)] px-2 text-[var(--text)]">
                    <HeroThumb hero={g} size="xs" />
                    <span className="truncate">{g.name}</span>
                  </div>
                  <div
                    className={`flex min-h-[44px] items-center justify-center rounded-[12px] border border-[var(--border)] px-2 text-[var(--text)] ${
                      g.universe === target.universe ? 'bg-[var(--lead)] text-[var(--lead-text)]' : 'bg-[var(--surface)] text-[var(--muted)]'
                    }`}
                  >
                    {UNIVERSE_META[g.universe].label}
                  </div>
                  <div
                    className={`flex min-h-[44px] items-center justify-center rounded-[12px] border border-[var(--border)] px-2 text-[var(--text)] ${
                      g.alignment === target.alignment ? 'bg-[var(--lead)] text-[var(--lead-text)]' : 'bg-[var(--surface)] text-[var(--muted)]'
                    }`}
                  >
                    {g.alignment}
                  </div>
                  <div
                    className={`flex min-h-[44px] items-center justify-center rounded-[12px] border border-[var(--border)] px-2 text-[var(--text)] ${
                      g.role === target.role ? 'bg-[var(--lead)] text-[var(--lead-text)]' : 'bg-[var(--surface)] text-[var(--muted)]'
                    }`}
                  >
                    {g.role}
                  </div>
                  <div
                    className={`flex min-h-[44px] items-center justify-center rounded-[12px] border border-[var(--border)] px-2 tabular-nums ${
                      rG === rT
                        ? 'bg-[var(--lead)] text-[var(--lead-text)]'
                        : 'bg-[var(--surface)] text-[var(--money)]'
                    }`}
                  >
                    {rG} {arrow}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function DuelMode({ onWin }: { onWin: (coins: number) => void }) {
  const [youCard, setYouCard] = useState<Hero>(() => pickRandomHero());
  const [foeCard, setFoeCard] = useState<Hero>(() => pickRandomHero());
  const [statKey, setStatKey] = useState(() => STAT_KEYS[Math.floor(Math.random() * STAT_KEYS.length)]);
  const [result, setResult] = useState<'idle' | 'win' | 'lose' | 'tie'>('idle');
  const [streak, setStreak] = useState(0);

  const fight = () => {
    const a = youCard.stats[statKey.key];
    const b = foeCard.stats[statKey.key];
    if (a > b) {
      setResult('win');
      setStreak((s) => s + 1);
      onWin(40);
    } else if (a < b) {
      setResult('lose');
      setStreak(0);
    } else {
      setResult('tie');
    }
  };

  const nextDuel = () => {
    const a = pickRandomHero();
    const b = pickRandomHero(new Set([a.id]));
    setYouCard(a);
    setFoeCard(b);
    setStatKey(STAT_KEYS[Math.floor(Math.random() * STAT_KEYS.length)]);
    setResult('idle');
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <div className="arcade-panel rounded-[16px] p-5 text-center">
        <h1 className="font-display flex items-center justify-center gap-2 text-[40px] leading-none text-[var(--text)]">
          <Swords className="h-7 w-7 text-[var(--muted)]" aria-hidden="true" />
          <span>DUEL 1V1</span>
        </h1>
        <p className="mt-2 flex flex-wrap items-center justify-center gap-2 text-[14px] text-[var(--muted)]">
          <span className="tabular-nums">
            Win Streak: <strong className="text-[var(--text)]">{streak}</strong>
          </span>
          <span>·</span>
          <span>Battle Stat:</span>
          <span className="arcade-chip inline-flex items-center gap-1.5 rounded-[8px] px-2.5 py-0.5 text-[12px] font-bold text-[var(--text)]">
            <span
              className="h-2.5 w-2.5 rounded-full border border-[var(--border)]"
              style={{ backgroundColor: statKey.color }}
              aria-hidden="true"
            />
            {statKey.label.toUpperCase()}
          </span>
        </p>
      </div>

      <div className="mt-6 grid items-center gap-6 md:grid-cols-[1fr_auto_1fr]">
        <div>
          <div className="mb-2 text-center font-display text-[20px] text-[var(--text)]">YOUR HERO</div>
          <HeroCard hero={youCard} variant="grid" />
        </div>

        <div className="text-center">
          <div className="font-display text-[40px] leading-none text-[var(--muted)]">VS</div>
          {result === 'idle' ? (
            <button
              type="button"
              onClick={fight}
              className="arcade-btn-primary mt-4 inline-flex min-h-[48px] items-center justify-center rounded-[12px] px-8 text-[16px] font-bold transition"
            >
              Clash
            </button>
          ) : (
            <div className="mt-4 flex flex-col items-center gap-3">
              <div
                className={`rounded-[12px] border border-[var(--border)] px-5 py-2 font-display text-[28px] leading-none tabular-nums ${
                  result === 'win'
                    ? 'bg-[var(--lead)] text-[var(--lead-text)]'
                    : result === 'lose'
                    ? 'bg-[var(--primary)] text-[var(--primary-text)] border-2 border-[var(--border)]'
                    : 'bg-[var(--surface)] text-[var(--text)]'
                }`}
              >
                {result === 'win' ? 'WIN +40' : result === 'lose' ? 'DEFEAT' : 'DRAW'}
              </div>
              <button
                type="button"
                onClick={nextDuel}
                className="arcade-btn-neutral inline-flex min-h-[44px] items-center justify-center rounded-[12px] px-5 text-[14px] font-bold transition"
              >
                Next Duel
              </button>
            </div>
          )}
        </div>

        <div>
          <div className="mb-2 text-center font-display text-[20px] text-[var(--muted)]">
            CHALLENGER
          </div>
          <HeroCard hero={foeCard} variant="grid" />
        </div>
      </div>
    </div>
  );
}
