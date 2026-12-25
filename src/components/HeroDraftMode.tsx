import { useState } from 'react';
import { Crown, RotateCcw } from 'lucide-react';
import { Hero, heroPowerRating, pickRandomHero } from '../data/heroes';
import { HeroCard } from './HeroCard';
import { HeroThumb } from './HeroThumb';

const TEAM_SIZE = 9;

function rollFive(exclude: Set<string>): Hero[] {
  const picks: Hero[] = [];
  const temp = new Set(exclude);
  for (let i = 0; i < 5; i++) {
    const h = pickRandomHero(temp);
    picks.push(h);
    temp.add(h.id);
  }
  return picks;
}

export function HeroDraftMode({ onComplete }: { onComplete: (coins: number) => void }) {
  const [team, setTeam] = useState<Hero[]>([]);
  const [choices, setChoices] = useState<Hero[]>(() => rollFive(new Set()));
  const [claimed, setClaimed] = useState(false);

  const pick = (hero: Hero) => {
    const nextTeam = [...team, hero];
    setTeam(nextTeam);
    if (nextTeam.length >= TEAM_SIZE) {
      if (!claimed) {
        onComplete(80);
        setClaimed(true);
      }
      setChoices([]);
    } else {
      const used = new Set(nextTeam.map((h) => h.id));
      setChoices(rollFive(used));
    }
  };

  const restart = () => {
    setTeam([]);
    setChoices(rollFive(new Set()));
    setClaimed(false);
  };

  const totalPower = team.reduce((acc, h) => acc + heroPowerRating(h), 0);
  const avgPower = team.length ? Math.round(totalPower / team.length) : 0;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="arcade-panel flex flex-wrap items-center justify-between gap-4 rounded-[16px] p-5">
        <div>
          <h1 className="font-display flex items-center gap-2 text-[28px] leading-none text-[var(--text)] sm:text-[40px]">
            <Crown className="h-6 w-6 text-[var(--money)]" aria-hidden="true" />
            <span>HERO DRAFT</span>
          </h1>
          <p className="mt-1 text-[14px] text-[var(--muted)]">
            Pick 1 of 5 random heroes per slot to build a 9-card squad.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="arcade-panel-deep rounded-[12px] px-4 py-2 text-center">
            <div className="text-[12px] font-semibold uppercase tracking-wide text-[var(--muted)]">
              Team Power
            </div>
            <div className="font-display text-[28px] leading-none text-[var(--money)] tabular-nums">
              {totalPower}
            </div>
          </div>
          <button
            type="button"
            onClick={restart}
            className="arcade-btn-neutral inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[12px] px-4 text-[14px] font-bold transition"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* 9-slot board */}
      <div className="mt-5 grid grid-cols-3 gap-2 sm:grid-cols-9">
        {Array.from({ length: TEAM_SIZE }).map((_, idx) => {
          const h = team[idx];
          return (
            <div
              key={idx}
              className={`flex min-h-[96px] flex-col items-center justify-center gap-1 rounded-[12px] border p-2 text-center ${
                h
                  ? 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)]'
                  : 'border-[var(--border)] bg-[var(--surface-deep)] text-[var(--muted)]'
              }`}
            >
              {h ? (
                <HeroThumb hero={h} size="md" />
              ) : (
                <span className="font-display text-[20px] leading-none text-[var(--muted)] tabular-nums">
                  {idx + 1}
                </span>
              )}
              <span className="w-full truncate text-[12px] font-semibold leading-tight">
                {h ? h.name : 'Empty'}
              </span>
              {h && (
                <span className="text-[12px] font-semibold text-[var(--money)] tabular-nums">
                  {heroPowerRating(h)}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Choices or finished */}
      {team.length < TEAM_SIZE ? (
        <div className="mt-6">
          <h2 className="font-display text-[20px] leading-none text-[var(--text)] sm:text-[28px]">
            SLOT {team.length + 1} OF {TEAM_SIZE} — PICK ONE HERO
          </h2>
          <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-5">
            {choices.map((h) => (
              <HeroCard key={h.id} hero={h} variant="grid" compact onClick={() => pick(h)} />
            ))}
          </div>
        </div>
      ) : (
        <div className="arcade-panel mt-6 rounded-[16px] p-6 text-center">
          <h2 className="font-display text-[40px] leading-none text-[var(--money)]">
            DRAFT COMPLETE
          </h2>
          <p className="mt-2 text-[14px] text-[var(--muted)] tabular-nums">
            Total Squad Power: <strong className="text-[var(--text)]">{totalPower}</strong> · Average
            Rating: <strong className="text-[var(--text)]">{avgPower}</strong>
          </p>
          <button
            type="button"
            onClick={restart}
            className="arcade-btn-primary mt-5 inline-flex min-h-[48px] items-center justify-center rounded-[12px] px-6 text-[16px] font-bold transition"
          >
            Draft another squad
          </button>
        </div>
      )}
    </div>
  );
}
