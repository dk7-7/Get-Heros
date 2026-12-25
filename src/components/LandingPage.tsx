import { ALL_UNIVERSES } from '../../shared/types';
import { HEROES } from '../../shared/catalog';
import { Bot, Crown, HelpCircle, KeyRound, PackageOpen, Swords, Users } from 'lucide-react';

export type AppRoute =
  | 'home'
  | 'multiplayer'
  | 'auction'
  | 'packs'
  | 'collection'
  | 'duel'
  | 'draft'
  | 'heroedle'
  | 'how-to-play'
  | 'about'
  | 'credits'
  | 'privacy';

interface LandingPageProps {
  onNavigate: (route: AppRoute) => void;
  onOpenAuth: (mode: 'register' | 'signin') => void;
  playerName: string | null;
}

export function LandingPage({ onNavigate, onOpenAuth, playerName }: LandingPageProps) {
  const modeCards: {
    route: AppRoute;
    title: string;
    subtitle: string;
    icon: typeof Bot;
  }[] = [
    {
      route: 'auction',
      title: 'Solo vs Bots',
      subtitle: 'Instant 4-player draft against AI rivals',
      icon: Bot,
    },
    {
      route: 'packs',
      title: 'Hero Packs',
      subtitle: 'Open 5-card packs and chase rare frames',
      icon: PackageOpen,
    },
    {
      route: 'draft',
      title: 'Hero Draft',
      subtitle: 'Pick 1 of 5 cards per slot to build a 9-hero team',
      icon: Crown,
    },
    {
      route: 'duel',
      title: 'Duel 1v1',
      subtitle: 'Quick head-to-head stat clash',
      icon: Swords,
    },
  ];

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-4 py-8 sm:py-12">
      {/* Compact Hero */}
      <section className="arcade-panel rounded-[16px] p-6 sm:p-10">
        <div className="max-w-2xl">
          <div className="arcade-chip inline-flex items-center gap-2 rounded-[8px] px-3 py-1.5 text-[12px] font-bold tracking-wide text-[var(--muted)] uppercase tabular-nums">
            {HEROES.length} cards across {ALL_UNIVERSES.length} collections
          </div>

          <h1 className="font-display mt-4 text-[40px] leading-[1.02] tracking-wide text-[var(--text)] sm:text-[64px]">
            BID. BUILD. <span className="text-[var(--money)]">BATTLE.</span>
          </h1>

          <p className="mt-3 text-[16px] leading-relaxed text-[var(--muted)]">
            Real-time multiplayer auction drafts for 2 to 10 players. Manage your{' '}
            <span className="font-bold text-[var(--money)] tabular-nums">$100</span> budget, outbid
            your friends before the timer hits zero, and pit your squad against theirs.
          </p>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={() => onNavigate('multiplayer')}
              className="arcade-btn-primary inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[12px] px-6 text-[16px] font-bold transition"
            >
              <Users className="h-5 w-5" aria-hidden="true" />
              <span>Create room</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('multiplayer')}
              className="arcade-btn-neutral inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[12px] px-6 text-[16px] font-bold transition"
            >
              <KeyRound className="h-5 w-5" aria-hidden="true" />
              <span>Join with code</span>
            </button>
          </div>

          <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-[14px] font-semibold text-[var(--muted)]">
            <span className="tabular-nums">2–10 live players</span>
            <span className="tabular-nums">{HEROES.length} cards</span>
            <span>{ALL_UNIVERSES.length} collections</span>
            <span>No email or ads</span>
          </div>
        </div>
      </section>

      {/* Compact 2x2 Mode Grid */}
      <section aria-labelledby="modes-heading" className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2
            id="modes-heading"
            className="font-display text-[28px] leading-none tracking-wide text-[var(--text)]"
          >
            MORE WAYS TO PLAY
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('heroedle')}
            className="arcade-chip inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] px-4 text-[14px] font-bold text-[var(--text)] transition hover:bg-[var(--primary)] hover:text-[var(--primary-text)]"
          >
            <HelpCircle className="h-4 w-4" aria-hidden="true" />
            <span>Heroedle</span>
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {modeCards.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.route}
                type="button"
                onClick={() => onNavigate(card.route)}
                className="arcade-panel group flex min-h-[88px] items-center gap-4 rounded-[16px] p-5 text-left transition hover:bg-[var(--surface-deep)]"
              >
                <div className="arcade-chip flex h-12 w-12 shrink-0 items-center justify-center rounded-[12px] text-[var(--blue)]">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="font-display text-[20px] leading-tight tracking-wide text-[var(--text)]">
                    {card.title}
                  </div>
                  <div className="mt-0.5 text-[14px] text-[var(--muted)]">{card.subtitle}</div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Compact Footer */}
      <footer className="border-t-2 border-[var(--border)] pt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Footer" className="flex flex-wrap items-center gap-1">
            {(
              [
                ['how-to-play', 'How to Play'],
                ['collection', 'Collection'],
                ['credits', 'Credits'],
                ['about', 'About'],
                ['privacy', 'Privacy'],
              ] as [AppRoute, string][]
            ).map(([route, label]) => (
              <button
                key={route}
                type="button"
                onClick={() => onNavigate(route)}
                className="inline-flex min-h-[44px] items-center rounded-[8px] px-3 text-[14px] font-bold text-[var(--muted)] transition hover:bg-[var(--surface)] hover:text-[var(--text)]"
              >
                {label}
              </button>
            ))}
          </nav>

          <button
            type="button"
            onClick={() => onOpenAuth('signin')}
            className="inline-flex min-h-[44px] items-center rounded-[8px] px-3 text-[14px] font-bold text-[var(--muted)] transition hover:bg-[var(--surface)] hover:text-[var(--text)]"
          >
            {playerName ? `Nickname: ${playerName}` : 'Set nickname'}
          </button>
        </div>

        <p className="mt-2 px-3 text-[12px] text-[var(--muted)]">
          Unofficial fan project. Not affiliated with or endorsed by Marvel, Disney, Lucasfilm,
          Skybound, Nintendo, Shueisha, or Cartoon Network.
        </p>
      </footer>
    </div>
  );
}
