import { ALL_UNIVERSES } from '../shared/types';
import { HEROES } from '../shared/catalog';
import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Crown,
  HelpCircle,
  BookOpen,
  Info,
  Shield,
  Image as ImageIcon,
  Swords,
  Users,
  Bot,
  X,
  User,
} from 'lucide-react';
import { AppRoute, LandingPage } from './components/LandingPage';
import { AuctionGame } from './components/AuctionGame';
import { MultiplayerRooms } from './components/MultiplayerRooms';
import { OwnedCard, PacksAndCollection } from './components/PacksAndCollection';
import { HeroDraftMode } from './components/HeroDraftMode';
import { DuelMode, HeroedleMode } from './components/HeroedleAndDuel';
import { CreditsPage } from './components/CreditsPage';
import { RarityPreviewPage } from './components/RarityPreviewPage';
import { CORE_HEROES } from '../shared/data/core-heroes';
import {
  parseRouteFromLocation,
  pushRouteUrl,
  ROUTE_TITLES,
} from './utils/router';
import { hasActiveMpSession } from './utils/mpSession';
import { ThemeToggleButton, useTheme } from './utils/theme';

const STORAGE_KEY = 'hero-drafts-state-v1';

interface SavedState {
  playerName: string | null;
  coins: number;
  cards: OwnedCard[];
}

const DEFAULT_STATE: SavedState = {
  playerName: null,
  coins: 300,
  cards: [
    { uid: 'starter-spider-man', heroId: 'spider-man', rarity: 'rare' },
    { uid: 'starter-iron-man', heroId: 'iron-man', rarity: 'epic' },
    { uid: 'starter-thor', heroId: 'thor', rarity: 'rare' },
  ],
};

function loadState(): SavedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<SavedState>;
    return {
      playerName: typeof parsed.playerName === 'string' ? parsed.playerName : null,
      coins: typeof parsed.coins === 'number' ? parsed.coins : DEFAULT_STATE.coins,
      cards: Array.isArray(parsed.cards) ? parsed.cards : DEFAULT_STATE.cards,
    };
  } catch {
    return DEFAULT_STATE;
  }
}

type OpenMenu = null | 'play' | 'more';

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() => {
    const fromUrl = parseRouteFromLocation();
    if (fromUrl !== 'home') return fromUrl;
    if (window.location.pathname === '/' && hasActiveMpSession()) return 'multiplayer';
    return 'home';
  });
  const [state, setState] = useState<SavedState>(loadState);
  const [authModal, setAuthModal] = useState<null | 'register' | 'signin'>(null);
  const [nameInput, setNameInput] = useState('');
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const [mpSessionActive, setMpSessionActive] = useState<boolean>(hasActiveMpSession);
  const { mode: themeMode, resolved: resolvedTheme, cycleMode: cycleTheme } = useTheme();
  const navRef = useRef<HTMLElement>(null);

  if (
    import.meta.env.DEV &&
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('preview') === 'rarities'
  ) {
    return <RarityPreviewPage />;
  }

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage errors
    }
  }, [state]);

  // Track active multiplayer room session so the auction's slim top bar owns the viewport
  useEffect(() => {
    if (route !== 'multiplayer') {
      setMpSessionActive(hasActiveMpSession());
      return;
    }
    const sync = () => setMpSessionActive(hasActiveMpSession());
    sync();
    const id = window.setInterval(sync, 250);
    window.addEventListener('storage', sync);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('storage', sync);
    };
  }, [route]);

  // Close dropdown menus on outside click or Escape
  useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenu]);

  // Close auth dialog on Escape
  useEffect(() => {
    if (!authModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAuthModal(null);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [authModal]);

  // Sync browser Back / Forward buttons and document title
  useEffect(() => {
    document.title = ROUTE_TITLES[route];
    const onPopState = () => {
      setRoute(parseRouteFromLocation());
      setOpenMenu(null);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [route]);

  const navigate = (next: AppRoute) => {
    setRoute(next);
    pushRouteUrl(next);
    setOpenMenu(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const addCoins = (amount: number) =>
    setState((s) => ({ ...s, coins: s.coins + amount }));

  const spendCoins = (amount: number): boolean => {
    if (state.coins < amount) return false;
    setState((s) => ({ ...s, coins: s.coins - amount }));
    return true;
  };

  const addCards = (newCards: OwnedCard[]) =>
    setState((s) => ({ ...s, cards: [...newCards, ...s.cards] }));

  const sellCard = (uid: string, value: number) =>
    setState((s) => ({
      ...s,
      coins: s.coins + value,
      cards: s.cards.filter((c) => c.uid !== uid),
    }));

  const submitAuth = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameInput.trim();
    if (!trimmed) return;
    setState((s) => ({ ...s, playerName: trimmed.slice(0, 18) }));
    setAuthModal(null);
    setNameInput('');
    navigate('auction');
  };

  const playItems: { id: AppRoute; label: string; desc: string; icon: typeof Users }[] = [
    { id: 'multiplayer', label: 'Multiplayer Rooms', desc: 'Live 2–10 player auctions', icon: Users },
    { id: 'auction', label: 'Solo vs Bots', desc: 'Instant 4-player draft', icon: Bot },
    { id: 'draft', label: 'Hero Draft', desc: 'Pick 9 cards from 5 options', icon: Crown },
    { id: 'duel', label: 'Duel 1v1', desc: 'Head-to-head stat clash', icon: Swords },
    { id: 'heroedle', label: 'Heroedle', desc: 'Daily mystery hero puzzle', icon: HelpCircle },
  ];

  const moreItems: { id: AppRoute; label: string; icon: typeof Info }[] = [
    { id: 'credits', label: 'Image Credits', icon: ImageIcon },
    { id: 'how-to-play', label: 'How to Play', icon: BookOpen },
    { id: 'about', label: 'About', icon: Info },
    { id: 'privacy', label: 'Privacy', icon: Shield },
  ];

  const isPlayRoute =
    route === 'multiplayer' ||
    route === 'auction' ||
    route === 'draft' ||
    route === 'duel' ||
    route === 'heroedle';

  const isMoreRoute =
    route === 'credits' ||
    route === 'how-to-play' ||
    route === 'about' ||
    route === 'privacy';

  const hideGlobalNav = route === 'multiplayer' && mpSessionActive;

  return (
    <div className="arcade-arena relative min-h-screen overflow-x-hidden">
      <div aria-hidden="true" className="arcade-pattern-layer pointer-events-none fixed inset-0 z-0" />
      {/* Global Navigation — hidden during active multiplayer room */}
      {!hideGlobalNav && (
        <header
          ref={navRef}
          className="sticky top-0 z-40 border-b-[3px] border-[var(--border)] bg-[var(--surface)]"
        >
          <div className="mx-auto max-w-6xl px-3 sm:px-4">
            {/* Desktop: single row. Mobile: compact brand row + 4 equal buttons */}
            <div className="flex flex-col sm:h-16 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              {/* Brand + Theme + Sign in */}
              <div className="flex h-12 items-center justify-between gap-2 sm:h-auto sm:contents">
                <button
                  type="button"
                  onClick={() => navigate('home')}
                  className="font-display inline-flex min-h-[44px] shrink-0 items-center gap-2 text-[24px] leading-none tracking-wide text-[var(--text)] sm:order-1 sm:text-[28px]"
                >
                  <img
                    src="/logo.jpg"
                    alt="Get Heroes logo"
                    className="h-8 w-8 rounded-[6px] border-2 border-[var(--border)] object-cover"
                  />
                  <span>
                    GET&nbsp;<span className="text-[var(--bid)]">HEROES</span>
                  </span>
                </button>

                <div className="flex shrink-0 items-center gap-2 sm:order-3">
                  <ThemeToggleButton mode={themeMode} resolved={resolvedTheme} onCycle={cycleTheme} />
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      setAuthModal('register');
                    }}
                    className="arcade-chip hidden min-h-[44px] items-center gap-1.5 rounded-[10px] px-3 text-[14px] font-bold text-[var(--text)] transition hover:bg-[var(--primary)] hover:text-[var(--primary-text)] sm:inline-flex"
                  >
                    <User className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" />
                    <span>{state.playerName ?? 'Sign in'}</span>
                  </button>
                </div>
              </div>

              {/* 4 Primary Nav Controls: Play, Collection, Packs, More */}
              <nav
                aria-label="Primary"
                className="relative grid grid-cols-4 gap-1.5 pb-2 sm:order-2 sm:flex sm:items-center sm:gap-2 sm:pb-0"
              >
                <button
                  type="button"
                  onClick={() => setOpenMenu((m) => (m === 'play' ? null : 'play'))}
                  aria-expanded={openMenu === 'play'}
                  aria-haspopup="menu"
                  className={`inline-flex min-h-[44px] items-center justify-center gap-1 rounded-[10px] border-2 px-2 text-[14px] font-bold whitespace-nowrap transition sm:px-4 ${
                    openMenu === 'play' || isPlayRoute
                      ? 'arcade-btn-primary'
                      : 'arcade-chip hover:bg-[var(--surface-deep)]'
                  }`}
                >
                  <span>Play</span>
                  <ChevronDown
                    className={`h-4 w-4 transition-transform ${
                      openMenu === 'play' ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>

                <button
                  type="button"
                  onClick={() => navigate('collection')}
                  className={`inline-flex min-h-[44px] items-center justify-center rounded-[10px] border-2 px-1.5 text-[14px] font-bold whitespace-nowrap transition sm:px-4 ${
                    route === 'collection'
                      ? 'arcade-btn-primary'
                      : 'arcade-chip hover:bg-[var(--surface-deep)]'
                  }`}
                >
                  Collection
                </button>

                <button
                  type="button"
                  onClick={() => navigate('packs')}
                  className={`inline-flex min-h-[44px] items-center justify-center rounded-[10px] border-2 px-2 text-[14px] font-bold whitespace-nowrap transition sm:px-4 ${
                    route === 'packs'
                      ? 'arcade-btn-primary'
                      : 'arcade-chip hover:bg-[var(--surface-deep)]'
                  }`}
                >
                  Packs
                </button>

                <button
                  type="button"
                  onClick={() => setOpenMenu((m) => (m === 'more' ? null : 'more'))}
                  aria-expanded={openMenu === 'more'}
                  aria-haspopup="menu"
                  className={`inline-flex min-h-[44px] items-center justify-center gap-1 rounded-[10px] border-2 px-2 text-[14px] font-bold whitespace-nowrap transition sm:px-4 ${
                    openMenu === 'more' || isMoreRoute
                      ? 'arcade-btn-primary'
                      : 'arcade-chip hover:bg-[var(--surface-deep)]'
                  }`}
                >
                  <span>More</span>
                  <ChevronDown
                    className={`h-4 w-4 transition-transform ${
                      openMenu === 'more' ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>

                {/* Play Dropdown */}
                {openMenu === 'play' && (
                  <div
                    role="menu"
                    className="arcade-panel absolute top-[calc(100%+4px)] left-0 z-50 w-full min-w-[260px] rounded-[16px] p-2 sm:w-72"
                  >
                    {playItems.map((item) => {
                      const Icon = item.icon;
                      const active = route === item.id;
                      return (
                        <button
                          key={item.id}
                          role="menuitem"
                          type="button"
                          onClick={() => navigate(item.id)}
                          className={`flex min-h-[44px] w-full items-center gap-3 rounded-[10px] px-3 py-2 text-left transition ${
                            active
                              ? 'bg-[var(--primary)] text-[var(--primary-text)]'
                              : 'text-[var(--text)] hover:bg-[var(--surface-deep)]'
                          }`}
                        >
                          <Icon
                            className={`h-4 w-4 shrink-0 ${
                              active ? 'text-[var(--primary-text)]' : 'text-[var(--muted)]'
                            }`}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <div className="text-[14px] font-bold leading-tight">
                              {item.label}
                            </div>
                            <div
                              className={`text-[12px] leading-tight ${
                                active ? 'text-[var(--primary-text)]/80' : 'text-[var(--muted)]'
                              }`}
                            >
                              {item.desc}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* More Dropdown */}
                {openMenu === 'more' && (
                  <div
                    role="menu"
                    className="arcade-panel absolute top-[calc(100%+4px)] right-0 z-50 w-full min-w-[220px] rounded-[16px] p-2 sm:w-60"
                  >
                    {moreItems.map((item) => {
                      const Icon = item.icon;
                      const active = route === item.id;
                      return (
                        <button
                          key={item.id}
                          role="menuitem"
                          type="button"
                          onClick={() => navigate(item.id)}
                          className={`flex min-h-[44px] w-full items-center gap-3 rounded-[10px] px-3 py-2 text-left text-[14px] font-bold transition ${
                            active
                              ? 'bg-[var(--primary)] text-[var(--primary-text)]'
                              : 'text-[var(--text)] hover:bg-[var(--surface-deep)]'
                          }`}
                        >
                          <Icon
                            className={`h-4 w-4 shrink-0 ${
                              active ? 'text-[var(--primary-text)]' : 'text-[var(--muted)]'
                            }`}
                            aria-hidden="true"
                          />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                    <div className="my-1 border-t-2 border-[var(--border)] sm:hidden" />
                    <button
                      role="menuitem"
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        setAuthModal('register');
                      }}
                      className="flex min-h-[44px] w-full items-center gap-3 rounded-[10px] px-3 py-2 text-left text-[14px] font-bold text-[var(--text)] hover:bg-[var(--surface-deep)] sm:hidden"
                    >
                      <User className="h-4 w-4 shrink-0 text-[var(--muted)]" aria-hidden="true" />
                      <span>{state.playerName ? `Player: ${state.playerName}` : 'Sign in'}</span>
                    </button>
                  </div>
                )}
              </nav>
            </div>
          </div>
        </header>
      )}

      {/* Active Route */}
      <main className="relative z-10">
        {route === 'home' && (
          <LandingPage
            onNavigate={navigate}
            onOpenAuth={(m) => setAuthModal(m)}
            playerName={state.playerName}
          />
        )}

        {route === 'multiplayer' && (
          <MultiplayerRooms
            defaultNickname={state.playerName}
            onAwardCoins={addCoins}
          />
        )}

        {route === 'auction' && (
          <AuctionGame
            playerName={state.playerName ?? 'You'}
            onWinCoins={addCoins}
          />
        )}

        {(route === 'packs' || route === 'collection') && (
          <PacksAndCollection
            mode={route}
            coins={state.coins}
            cards={state.cards}
            onSpendCoins={spendCoins}
            onAddCards={addCards}
            onSellCard={sellCard}
          />
        )}

        {route === 'draft' && <HeroDraftMode onComplete={addCoins} />}

        {route === 'duel' && <DuelMode onWin={addCoins} />}

        {route === 'heroedle' && <HeroedleMode onWin={addCoins} />}

        {route === 'credits' && <CreditsPage />}

        {route === 'how-to-play' && (
          <div className="mx-auto max-w-3xl px-4 py-8">
            <div className="arcade-panel space-y-4 rounded-[16px] p-6">
              <h1 className="font-display text-[40px] leading-none text-[var(--text)]">
                HOW TO PLAY
              </h1>
              <p className="text-[16px] text-[var(--muted)]">
                Every player starts with{' '}
                <strong className="text-[var(--money)] tabular-nums">$100</strong> and{' '}
                <strong className="text-[var(--text)]">empty squad slots</strong>. Heroes from up to{' '}
                {ALL_UNIVERSES.length} collections appear one by one on the auction block.
              </p>
              <ul className="list-disc space-y-2 pl-5 text-[14px] text-[var(--text)]">
                <li>
                  Bid higher than the current price to take the lead, or skip to save your budget
                  for the next hero.
                </li>
                <li>
                  When the timer hits zero or everyone else skips, the highest bidder wins the lot
                  and pays that amount out of their budget.
                </li>
                <li>
                  Once squads are full or broke, every squad faces every other squad in round-robin
                  showdowns. Most wins takes the trophy.
                </li>
                <li>
                  Open 5-card Hero Packs to unlock Rare, Epic, Legendary, Ultra Rare,
                  Secret Rare, and Rainbow frames across all collections.
                </li>
              </ul>
              <button
                type="button"
                onClick={() => navigate('multiplayer')}
                className="arcade-btn-primary inline-flex min-h-[44px] items-center justify-center rounded-[12px] px-6 text-[16px] font-bold transition"
              >
                Create or Join Room
              </button>
            </div>
          </div>
        )}

        {route === 'about' && (
          <div className="mx-auto max-w-3xl px-4 py-8">
            <div className="arcade-panel space-y-4 rounded-[16px] p-6">
              <h1 className="font-display text-[40px] leading-none text-[var(--text)]">ABOUT</h1>
              <p className="text-[16px] text-[var(--muted)]">
                Get Heroes features real-time Socket.IO multiplayer rooms (2–10 players) across
                <strong className="text-[var(--text)]"> {HEROES.length} cards in {ALL_UNIVERSES.length} collections</strong>. Packs,
                Collection, Hero Draft, Duel 1v1, and Heroedle share the same roster.
              </p>
              <div className="arcade-panel-deep rounded-[12px] p-4 text-[14px] text-[var(--muted)]">
                <h2 className="font-display text-[20px] text-[var(--text)]">Artwork Sources</h2>
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  <li>
                    <strong className="text-[var(--text)]">Pokémon:</strong> Remote HTTPS official
                    artwork URLs from PokéAPI (<code>pokeapi.co</code>).
                  </li>
                  <li>
                    <strong className="text-[var(--text)]">Dragon Ball &amp; Naruto:</strong> Remote HTTPS
                    portrait URLs from AniList GraphQL API (<code>anilist.co</code>).
                  </li>
                  <li>
                    <strong className="text-[var(--text)]">Missing / Local Assets:</strong> Optional
                    local WebPs in <code>public/heroes/</code> take priority; otherwise an original
                    geometric SVG card-back placeholder is shown. Core pack heroes:{' '}
                    {CORE_HEROES.map((h) => h.name).join(', ')}.
                  </li>
                </ul>
              </div>
              <button
                type="button"
                onClick={() => navigate('credits')}
                className="arcade-btn-neutral inline-flex min-h-[44px] items-center justify-center rounded-[12px] px-5 text-[14px] font-bold"
              >
                View Image Credits
              </button>
            </div>
          </div>
        )}

        {route === 'privacy' && (
          <div className="mx-auto max-w-3xl px-4 py-8">
            <div className="arcade-panel space-y-3 rounded-[16px] p-6">
              <h1 className="font-display text-[40px] leading-none text-[var(--text)]">PRIVACY</h1>
              <p className="text-[16px] text-[var(--muted)]">
                This local build collects no analytics, uses no tracking cookies, and never sends
                personal data off your device. Your nickname, coin balance, and card collection live
                exclusively in your browser&apos;s local storage.
              </p>
            </div>
          </div>
        )}
      </main>

      {/* Sign In / Create Hero Dialog */}
      {authModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="auth-dialog-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAuthModal(null);
          }}
        >
          <div className="arcade-panel relative w-full max-w-md rounded-[16px] p-6">
            <button
              type="button"
              onClick={() => setAuthModal(null)}
              aria-label="Close"
              className="arcade-chip absolute top-3 right-3 inline-flex h-11 w-11 items-center justify-center rounded-[12px] text-[var(--text)] hover:bg-[var(--surface-deep)]"
            >
              <X className="h-5 w-5" />
            </button>
            <h2
              id="auth-dialog-title"
              className="font-display text-[28px] leading-none text-[var(--text)]"
            >
              {authModal === 'register' ? 'SET YOUR NICKNAME' : 'SIGN IN'}
            </h2>
            <p className="mt-2 text-[14px] text-[var(--muted)]">
              Pick a nickname — no email, no password, no ads. Saved locally in your browser.
            </p>
            <form onSubmit={submitAuth} className="mt-4 space-y-3">
              <label htmlFor="auth-nickname" className="sr-only">
                Nickname
              </label>
              <input
                id="auth-nickname"
                type="text"
                autoFocus
                maxLength={18}
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="e.g. Nova, Stark, JediAce"
                className="arcade-input min-h-[44px] w-full rounded-[12px] px-4 text-[14px] font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              />
              <button
                type="submit"
                className="arcade-btn-primary inline-flex min-h-[44px] w-full items-center justify-center rounded-[12px] px-5 text-[16px] font-bold transition"
              >
                {authModal === 'register' ? 'Save & Play Solo' : 'Continue'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
