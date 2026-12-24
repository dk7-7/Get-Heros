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
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-[16px] border border-white/[0.08] bg-[#151922] p-5">
        <div>
          <h1 className="font-display flex items-center gap-2 text-[28px] leading-none text-[#F4F6FA] sm:text-[40px]">
            <Crown className="h-6 w-6 text-[#FFC53D]" aria-hidden="true" />
            <span>HERO DRAFT</span>
          </h1>
          <p className="mt-1 text-[14px] text-[#A3ABBA]">
            Pick 1 of 5 random heroes per slot to build a 9-card squad.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="rounded-[12px] border border-white/[0.08] bg-[#0B0D12] px-4 py-2 text-center">
            <div className="text-[12px] font-semibold uppercase tracking-wide text-[#A3ABBA]">
              Team Power
            </div>
            <div className="font-display text-[28px] leading-none text-[#FFC53D] tabular-nums">
              {totalPower}
            </div>
          </div>
          <button
            type="button"
            onClick={restart}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[12px] border border-white/[0.08] bg-[#0B0D12] px-4 text-[14px] font-semibold text-[#F4F6FA] transition-colors hover:border-white/20"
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
                  ? 'border-white/[0.16] bg-[#151922] text-[#F4F6FA]'
                  : 'border-white/[0.08] bg-[#0B0D12] text-[#A3ABBA]'
              }`}
            >
              {h ? (
                <HeroThumb hero={h} size="md" />
              ) : (
                <span className="font-display text-[20px] leading-none text-[#A3ABBA] tabular-nums">
                  {idx + 1}
                </span>
              )}
              <span className="w-full truncate text-[12px] font-semibold leading-tight">
                {h ? h.name : 'Empty'}
              </span>
              {h && (
                <span className="text-[12px] font-semibold text-[#FFC53D] tabular-nums">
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
          <h2 className="font-display text-[20px] leading-none text-[#F4F6FA] sm:text-[28px]">
            SLOT {team.length + 1} OF {TEAM_SIZE} — PICK ONE HERO
          </h2>
          <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-5">
            {choices.map((h) => (
              <HeroCard key={h.id} hero={h} variant="grid" compact onClick={() => pick(h)} />
            ))}
          </div>
        </div>
      ) : (
        <div className="mt-6 rounded-[16px] border border-white/[0.08] bg-[#151922] p-6 text-center">
          <h2 className="font-display text-[40px] leading-none text-[#FFC53D]">
            DRAFT COMPLETE
          </h2>
          <p className="mt-2 text-[14px] text-[#A3ABBA] tabular-nums">
            Total Squad Power: <strong className="text-[#F4F6FA]">{totalPower}</strong> · Average
            Rating: <strong className="text-[#F4F6FA]">{avgPower}</strong>
          </p>
          <button
            type="button"
            onClick={restart}
            className="mt-5 inline-flex min-h-[48px] items-center justify-center rounded-[12px] bg-[#D62F35] px-6 text-[16px] font-semibold text-[#F4F6FA] transition-colors hover:brightness-110"
          >
            Draft another squad
          </button>
        </div>
      )}
    </div>
  );
}
