import { useEffect, useMemo, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import {
  Bot,
  Check,
  Copy,
  Crown,
  Gavel,
  LogOut,
  Plus,
  Trash2,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  ALL_UNIVERSES,
  DEFAULT_ROOM_SETTINGS,
  type CollectionMode,
  type RoomSettings,
  type RoomSnapshot,
  type SessionInfo,
  type SocketAck,
  type Universe,
} from '../../shared/types';
import {
  BUDGET_STEP,
  MAX_BUDGET_PER_PLAYER,
  MIN_BUDGET_PER_PLAYER,
} from '../../shared/rules';
import { UNIVERSE_META } from '../data/heroes';
import { getHeroImage } from '../../shared/image-manifest';
import { extractRoomCodeFromUrl, syncRoomUrl } from '../utils/router';
import { loadMpSession, removeMpSession, saveMpSession } from '../utils/mpSession';
import { AuctionStage } from './AuctionStage';
import { BattleSequence } from './BattleSequence';
import { ResultsPage } from './ResultsPage';

const AWARDED_KEY = 'hero-drafts-awarded-battles-v1';

function hasBattleBeenAwarded(battleId: string): boolean {
  try {
    const raw = localStorage.getItem(AWARDED_KEY);
    if (!raw) return false;
    const ids = JSON.parse(raw) as string[];
    return Array.isArray(ids) && ids.includes(battleId);
  } catch {
    return false;
  }
}

function markBattleAwarded(battleId: string) {
  try {
    const raw = localStorage.getItem(AWARDED_KEY);
    const ids = raw ? ((JSON.parse(raw) as string[]) ?? []) : [];
    const next = Array.from(new Set([battleId, ...ids])).slice(0, 40);
    localStorage.setItem(AWARDED_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

interface MultiplayerRoomsProps {
  defaultNickname: string | null;
  onAwardCoins: (coins: number) => void;
}

/** Intentional geometric SVG card-back emblem for broken/missing cover art. */
function CoverEmblem() {
  return (
    <div
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] border-2 border-[var(--border)] bg-[var(--surface-deep)]"
      aria-hidden="true"
    >
      <svg width="22" height="22" viewBox="0 0 48 48" fill="none">
        <circle cx="24" cy="24" r="19" stroke="var(--muted)" strokeOpacity="0.5" strokeWidth="2" />
        <polygon
          points="24,11 27,20 36,20 29,26 31.5,35 24,29.5 16.5,35 19,26 12,20 21,20"
          stroke="var(--text)"
          strokeWidth="2"
          fill="none"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

/** Collection tile with real cover art + onError fallback to geometric CardBack emblem. */
function CollectionTile({
  universe,
  selected,
  disabled,
  onClick,
}: {
  universe: Universe;
  selected: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const meta = UNIVERSE_META[universe];
  const cover = meta.coverHeroId ? getHeroImage(meta.coverHeroId) : null;
  const src = cover?.thumb ?? cover?.card;

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      data-collection={universe}
      className={`relative flex min-h-[48px] items-center gap-2 overflow-hidden rounded-[10px] border-2 p-1.5 text-left transition ${
        selected
          ? 'border-[var(--border)] bg-[var(--primary)] text-[var(--primary-text)] shadow-[var(--arcade-shadow-sm)]'
          : 'border-[var(--border)] bg-[var(--surface-deep)] text-[var(--text)] hover:bg-[var(--surface)]'
      } disabled:cursor-default`}
    >
      {src && !imgFailed ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="h-9 w-9 shrink-0 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] object-cover object-top"
        />
      ) : (
        <CoverEmblem />
      )}
      <div className="min-w-0 leading-tight">
        <div className="truncate text-[12px] font-bold">{meta.label}</div>
        <div
          className={`text-[12px] tabular-nums ${
            selected ? 'text-[var(--primary-text)]/80' : 'text-[var(--muted)]'
          }`}
        >
          {meta.count} cards
        </div>
      </div>
    </button>
  );
}

export function MultiplayerRooms({ defaultNickname, onAwardCoins }: MultiplayerRoomsProps) {
  const socketRef = useRef<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const sessionRef = useRef<SessionInfo | null>(null);
  sessionRef.current = session;
  const [rejoinCandidate, setRejoinCandidate] = useState<SessionInfo | null>(() =>
    loadMpSession(extractRoomCodeFromUrl())
  );
  const [rejoining, setRejoining] = useState(false);
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pendingAction, setPendingAction] = useState<'bid' | 'skip' | null>(null);
  const [showingResults, setShowingResults] = useState(false);
  const [replayKey, setReplayKey] = useState(0);

  // Entry form
  const [nickname, setNickname] = useState(defaultNickname ?? '');
  const [joinCode, setJoinCode] = useState(() => {
    return (extractRoomCodeFromUrl() ?? '').slice(0, 6);
  });
  const [draftSettings, setDraftSettings] = useState<RoomSettings>(DEFAULT_ROOM_SETTINGS);

  // Server clock tracking for smooth countdown
  const [clockOffset, setClockOffset] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const awardedRef = useRef<string | null>(null);

  useEffect(() => {
    const socketUrl = import.meta.env.VITE_SOCKET_URL?.trim() || undefined;
    const socket = io(socketUrl, {
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: 10,
      transports: ['websocket', 'polling'],
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      const active = sessionRef.current;
      if (active) {
        socket.emit(
          'room:rejoin',
          { code: active.code, sessionToken: active.sessionToken },
          (res: SocketAck<{ session: SessionInfo; snapshot: RoomSnapshot }>) => {
            if (res.ok) {
              saveMpSession(res.session);
              setSession(res.session);
              setSnapshot(res.snapshot);
              setClockOffset(res.snapshot.serverTime - Date.now());
              setError(null);
            } else {
              removeMpSession(active.code);
              setSession(null);
              setSnapshot(null);
              setRejoinCandidate(null);
              setError(res.error);
            }
          }
        );
        return;
      }

      const saved = loadMpSession(extractRoomCodeFromUrl());
      if (saved) {
        socket.emit(
          'room:can-rejoin',
          { code: saved.code, sessionToken: saved.sessionToken },
          (res: SocketAck<{ code: string; phase: string; nickname: string }>) => {
            if (res.ok) {
              setRejoinCandidate(saved);
            } else {
              removeMpSession(saved.code);
              setRejoinCandidate(null);
            }
          }
        );
      }
    });

    socket.on('disconnect', () => {
      setConnected(false);
    });

    socket.on('room:state', (next: RoomSnapshot) => {
      setSnapshot(next);
      setClockOffset(next.serverTime - Date.now());
    });

    socket.on('room:closed', (payload: { reason?: string }) => {
      setError(payload?.reason ?? 'Room closed.');
      removeMpSession(sessionRef.current?.code);
      setSession(null);
      setSnapshot(null);
      setRejoinCandidate(null);
    });

    socket.on('room:ended', (payload: { by?: string }) => {
      setError(payload?.by ? `${payload.by} ended the game.` : 'The host ended the game.');
      removeMpSession(sessionRef.current?.code);
      setSession(null);
      setSnapshot(null);
      setRejoinCandidate(null);
    });

    socket.on('room:session-replaced', (payload: { reason?: string }) => {
      setError(payload?.reason ?? 'Your seat was taken over by another tab.');
      setSession(null);
      setSnapshot(null);
      setRejoinCandidate(loadMpSession(extractRoomCodeFromUrl()));
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, []);

  // Sync URL with active room code (/room/CODE or /rooms)
  useEffect(() => {
    if (snapshot?.code) {
      syncRoomUrl(snapshot.code);
    } else if (!extractRoomCodeFromUrl()) {
      syncRoomUrl(null);
    }
  }, [snapshot?.code]);

  // Tick local animation clock for smooth per-turn countdown ring
  useEffect(() => {
    if (!snapshot || snapshot.phase !== 'bidding') return;
    const id = window.setInterval(() => setNowMs(Date.now()), 120);
    return () => window.clearInterval(id);
  }, [snapshot?.phase]);

  // Preload next lot hero portrait
  useEffect(() => {
    const url = snapshot?.auction?.nextImageUrl;
    if (url) new Image().src = url;
  }, [snapshot?.auction?.nextImageUrl]);

  // Award local coins strictly once per battleId (persisted across refresh/skip/replay)
  useEffect(() => {
    if (!snapshot || snapshot.phase !== 'battle' || !snapshot.battleResults || !session) return;
    const battleId = snapshot.battleResults.battleId;
    if (awardedRef.current === battleId || hasBattleBeenAwarded(battleId)) {
      awardedRef.current = battleId;
      return;
    }
    const mine = snapshot.battleResults.standings.find((s) => s.playerId === session.playerId);
    if (mine) {
      awardedRef.current = battleId;
      markBattleAwarded(battleId);
      onAwardCoins(mine.coinsAwarded);
    }
  }, [snapshot, session, onAwardCoins]);

  // Restore per-player skip state if refreshed after skipping/finishing battle playback
  useEffect(() => {
    const battleId = snapshot?.battleResults?.battleId;
    if (!battleId) {
      setShowingResults(false);
      return;
    }
    try {
      if (sessionStorage.getItem(`hero-drafts-skipped-${battleId}`) === '1') {
        setShowingResults(true);
      } else {
        setShowingResults(false);
      }
    } catch {
      setShowingResults(false);
    }
  }, [snapshot?.battleResults?.battleId]);

  const finishBattlePlayback = () => {
    const battleId = snapshot?.battleResults?.battleId;
    if (battleId) {
      try {
        sessionStorage.setItem(`hero-drafts-skipped-${battleId}`, '1');
      } catch {
        // ignore
      }
    }
    setShowingResults(true);
  };

  const handleWatchReplay = () => {
    setShowingResults(false);
    setReplayKey((k) => k + 1);
  };

  const handleRematch = () => {
    setError(null);
    socketRef.current?.emit('room:rematch', {}, (res: SocketAck) => {
      if (!res.ok) setError(res.error);
    });
  };

  const handleEndGame = () => {
    setError(null);
    socketRef.current?.emit('room:end', {}, (res: SocketAck) => {
      if (!res.ok) {
        setError(res.error);
        return;
      }
      removeMpSession(sessionRef.current?.code);
      setSession(null);
      setSnapshot(null);
      setRejoinCandidate(null);
    });
  };

  const me = useMemo(() => {
    if (!snapshot || !session) return null;
    return snapshot.players.find((p) => p.id === session.playerId) ?? null;
  }, [snapshot, session]);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    socketRef.current?.emit(
      'room:create',
      { nickname, settings: draftSettings },
      (res: SocketAck<{ session: SessionInfo; snapshot: RoomSnapshot }>) => {
        if (!res.ok) {
          setError(res.error);
          return;
        }
        saveMpSession(res.session);
        setRejoinCandidate(null);
        setSession(res.session);
        setSnapshot(res.snapshot);
        setClockOffset(res.snapshot.serverTime - Date.now());
      }
    );
  };

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    socketRef.current?.emit(
      'room:join',
      { code: joinCode, nickname },
      (res: SocketAck<{ session: SessionInfo; snapshot: RoomSnapshot }>) => {
        if (!res.ok) {
          setError(res.error);
          return;
        }
        saveMpSession(res.session);
        setRejoinCandidate(null);
        setSession(res.session);
        setSnapshot(res.snapshot);
        setClockOffset(res.snapshot.serverTime - Date.now());
      }
    );
  };

  const handleRejoin = () => {
    if (!rejoinCandidate || !socketRef.current) return;
    setError(null);
    setRejoining(true);
    socketRef.current.emit(
      'room:rejoin',
      { code: rejoinCandidate.code, sessionToken: rejoinCandidate.sessionToken },
      (res: SocketAck<{ session: SessionInfo; snapshot: RoomSnapshot }>) => {
        setRejoining(false);
        if (!res.ok) {
          removeMpSession(rejoinCandidate.code);
          setRejoinCandidate(null);
          setError(res.error);
          return;
        }
        saveMpSession(res.session);
        setRejoinCandidate(null);
        setSession(res.session);
        setSnapshot(res.snapshot);
        setClockOffset(res.snapshot.serverTime - Date.now());
      }
    );
  };

  const updateSettings = (patch: Partial<RoomSettings>) => {
    setError(null);
    socketRef.current?.emit('room:update-settings', patch, (res: SocketAck) => {
      if (!res.ok) setError(res.error);
    });
  };

  const selectCollectionMode = (mode: CollectionMode) => {
    if (!snapshot) return;
    if (mode === 'mixed') {
      updateSettings({
        collectionMode: 'mixed',
        universes: snapshot.settings.universes.length > 0 ? snapshot.settings.universes : ALL_UNIVERSES,
      });
    } else {
      updateSettings({
        collectionMode: mode,
        universes: [mode],
      });
    }
  };

  const toggleUniverse = (u: Universe) => {
    if (!snapshot) return;
    const has = snapshot.settings.universes.includes(u);
    const next = has
      ? snapshot.settings.universes.filter((x) => x !== u)
      : [...snapshot.settings.universes, u];
    if (next.length === 0) return;
    updateSettings({ collectionMode: 'mixed', universes: next });
  };

  const handleStart = () => {
    setError(null);
    socketRef.current?.emit('room:start', {}, (res: SocketAck) => {
      if (!res.ok) setError(res.error);
    });
  };

  const handleBid = (amount: number) => {
    setError(null);
    setPendingAction('bid');
    socketRef.current?.emit('auction:bid', { amount }, (res: SocketAck) => {
      setPendingAction(null);
      if (!res.ok) setError(res.error);
    });
  };

  const handleSkip = () => {
    setError(null);
    setPendingAction('skip');
    socketRef.current?.emit('auction:skip', {}, (res: SocketAck) => {
      setPendingAction(null);
      if (!res.ok) setError(res.error);
    });
  };

  const handleHostPass = () => {
    setError(null);
    socketRef.current?.emit('auction:host-pass', {}, (res: SocketAck) => {
      if (!res.ok) setError(res.error);
    });
  };

  const handleLeave = () => {
    const code = sessionRef.current?.code;
    socketRef.current?.emit('room:leave', {}, () => {
      removeMpSession(code);
      setRejoinCandidate(null);
      setSession(null);
      setSnapshot(null);
      setError(null);
      awardedRef.current = null;
    });
  };

  const copyInvite = () => {
    if (!snapshot || !navigator.clipboard?.writeText) return;
    const url = `${window.location.origin}/room/${snapshot.code}`;
    navigator.clipboard
      .writeText(url)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      })
      .catch(() => {});
  };

  // --- ENTRY VIEW (Create or Join) ---
  if (!snapshot || !session) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8 text-[var(--text)]">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-[40px] leading-none tracking-wide text-[var(--text)]">
              Multiplayer Rooms
            </h1>
            <p className="mt-1 text-[14px] text-[var(--muted)]">
              Live auctions for 2–10 players across {ALL_UNIVERSES.length} collections.
            </p>
          </div>
          <span
            className={`arcade-chip inline-flex h-8 items-center gap-1.5 rounded-[8px] px-3 text-[12px] font-bold ${
              connected ? 'text-[var(--lead)]' : 'text-[var(--urgent)]'
            }`}
          >
            {connected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            {connected ? 'Server Online' : 'Connecting...'}
          </span>
        </div>

        {error && (
          <div className="mb-4 rounded-[12px] border-2 border-[var(--border)] bg-[var(--urgent)] px-4 py-3 text-[14px] font-bold text-[var(--urgent-text)]">
            {error}
          </div>
        )}

        {rejoinCandidate && (
          <div className="arcade-panel mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[16px] p-5">
            <div>
              <div className="font-display text-[24px] leading-none tracking-wide text-[var(--text)]">
                Rejoin Room {rejoinCandidate.code}
              </div>
              <p className="mt-1 text-[14px] text-[var(--muted)]">
                Saved seat for <span className="font-bold text-[var(--text)]">{rejoinCandidate.nickname}</span>
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!connected || rejoining}
                onClick={handleRejoin}
                className="arcade-btn-primary min-h-[44px] rounded-[10px] px-5 text-[14px] font-bold transition disabled:opacity-50"
              >
                {rejoining ? 'Rejoining...' : 'Rejoin game'}
              </button>
              <button
                type="button"
                onClick={() => {
                  removeMpSession(rejoinCandidate.code);
                  setRejoinCandidate(null);
                }}
                className="arcade-btn-neutral min-h-[44px] rounded-[10px] px-4 text-[14px] font-bold transition"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          {/* Create Room */}
          <section className="arcade-panel rounded-[16px] p-6">
            <h2 className="font-display text-[28px] leading-none tracking-wide text-[var(--text)]">
              Create a Room
            </h2>
            <p className="mt-1 text-[14px] text-[var(--muted)]">
              Get a 6-character code and host controls.
            </p>

            <form onSubmit={handleCreate} className="mt-5 space-y-4">
              <label className="block">
                <span className="text-[12px] font-bold uppercase tracking-wider text-[var(--muted)]">
                  Nickname
                </span>
                <input
                  type="text"
                  maxLength={18}
                  required
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder="Your name"
                  className="arcade-input mt-1.5 min-h-[44px] w-full rounded-[8px] px-3 text-[14px] font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-[12px] font-bold uppercase tracking-wider text-[var(--muted)]">
                    Max Players
                  </span>
                  <input
                    type="number"
                    min={2}
                    max={10}
                    value={draftSettings.maxPlayers}
                    onChange={(e) =>
                      setDraftSettings((s) => ({ ...s, maxPlayers: Number(e.target.value) }))
                    }
                    className="arcade-input mt-1.5 min-h-[44px] w-full rounded-[8px] px-3 text-[14px] font-semibold tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                  />
                </label>
                <label className="block">
                  <span className="text-[12px] font-bold uppercase tracking-wider text-[var(--muted)]">
                    Slots / Player
                  </span>
                  <input
                    type="number"
                    min={2}
                    max={10}
                    value={draftSettings.slotsPerPlayer}
                    onChange={(e) =>
                      setDraftSettings((s) => ({ ...s, slotsPerPlayer: Number(e.target.value) }))
                    }
                    className="arcade-input mt-1.5 min-h-[44px] w-full rounded-[8px] px-3 text-[14px] font-semibold tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                  />
                </label>
              </div>

              <div className="arcade-panel-deep space-y-3 rounded-[10px] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-bold uppercase tracking-wider text-[var(--muted)]">
                    Budget / Player
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[14px] font-bold text-[var(--money)]">$</span>
                    <input
                      type="number"
                      aria-label="Budget per player"
                      min={MIN_BUDGET_PER_PLAYER}
                      max={MAX_BUDGET_PER_PLAYER}
                      step={BUDGET_STEP}
                      value={draftSettings.budgetPerPlayer}
                      onChange={(e) => {
                        const raw = Number(e.target.value);
                        if (!Number.isFinite(raw)) return;
                        const clamped = Math.max(
                          MIN_BUDGET_PER_PLAYER,
                          Math.min(MAX_BUDGET_PER_PLAYER, Math.round(raw / BUDGET_STEP) * BUDGET_STEP)
                        );
                        setDraftSettings((s) => ({ ...s, budgetPerPlayer: clamped }));
                      }}
                      className="min-h-[38px] w-24 rounded-[8px] border-2 border-[var(--border)] bg-[var(--surface)] px-2.5 text-right text-[14px] font-bold tabular-nums text-[var(--money)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                    />
                  </div>
                </div>
                <input
                  type="range"
                  aria-label="Budget slider"
                  min={MIN_BUDGET_PER_PLAYER}
                  max={MAX_BUDGET_PER_PLAYER}
                  step={BUDGET_STEP}
                  value={draftSettings.budgetPerPlayer}
                  onChange={(e) =>
                    setDraftSettings((s) => ({ ...s, budgetPerPlayer: Number(e.target.value) }))
                  }
                  className="h-2 w-full cursor-pointer accent-[var(--primary)]"
                />
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-[12px] font-bold uppercase tracking-wider text-[var(--muted)]">
                        Turn timer
                      </div>
                      <div className="text-[12px] text-[var(--muted)]">
                        {draftSettings.turnTimerEnabled
                          ? `On (${draftSettings.decisionTimeSeconds}s per turn)`
                          : 'Off (no time limit)'}
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-label="Turn timer"
                      aria-checked={draftSettings.turnTimerEnabled}
                      onClick={() =>
                        setDraftSettings((s) => ({ ...s, turnTimerEnabled: !s.turnTimerEnabled }))
                      }
                      className={`min-h-[44px] min-w-[68px] rounded-[8px] border-2 px-3 text-[12px] font-bold transition ${
                        draftSettings.turnTimerEnabled
                          ? 'border-[var(--border)] bg-[var(--lead)] text-[var(--lead-text)]'
                          : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]'
                      }`}
                    >
                      {draftSettings.turnTimerEnabled ? 'On' : 'Off'}
                    </button>
                  </div>
                  {draftSettings.turnTimerEnabled && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[12px] font-bold">
                        <span className="uppercase tracking-wider text-[var(--muted)]">Decision time</span>
                        <span className="tabular-nums text-[var(--text)]">{draftSettings.decisionTimeSeconds}s</span>
                      </div>
                      <input
                        type="range"
                        aria-label="Decision time"
                        min={20}
                        max={60}
                        step={5}
                        value={draftSettings.decisionTimeSeconds}
                        onChange={(e) =>
                          setDraftSettings((s) => ({ ...s, decisionTimeSeconds: Number(e.target.value) }))
                        }
                        className="h-2 w-full cursor-pointer accent-[var(--primary)]"
                      />
                    </div>
                  )}
                </div>
                <div className="flex items-center justify-between pt-1">
                  <div>
                    <div className="text-[12px] font-bold uppercase tracking-wider text-[var(--muted)]">
                      Battle Luck
                    </div>
                    <div className="text-[12px] text-[var(--muted)]">
                      {draftSettings.luckEnabled ? 'On (-10% to +10% per stat)' : 'Off (pure stat totals)'}
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={draftSettings.luckEnabled}
                    onClick={() =>
                      setDraftSettings((s) => ({ ...s, luckEnabled: !s.luckEnabled }))
                    }
                    className={`min-h-[44px] min-w-[68px] rounded-[8px] border-2 px-3 text-[12px] font-bold transition ${
                      draftSettings.luckEnabled
                        ? 'border-[var(--border)] bg-[var(--lead)] text-[var(--lead-text)]'
                        : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]'
                    }`}
                  >
                    {draftSettings.luckEnabled ? 'On' : 'Off'}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={!connected}
                className="arcade-btn-primary inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] px-4 text-[16px] font-bold transition disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Plus className="h-5 w-5" /> Create Room
              </button>
            </form>
          </section>

          {/* Join Room */}
          <section className="arcade-panel flex flex-col justify-between rounded-[16px] p-6">
            <div>
              <h2 className="font-display text-[28px] leading-none tracking-wide text-[var(--text)]">
                Join with Code
              </h2>
              <p className="mt-1 text-[14px] text-[var(--muted)]">
                Enter the 6-character code from your host.
              </p>

              <form onSubmit={handleJoin} id="join-room-form" className="mt-5 space-y-4">
                <label className="block">
                  <span className="text-[12px] font-bold uppercase tracking-wider text-[var(--muted)]">
                    Nickname
                  </span>
                  <input
                    type="text"
                    maxLength={18}
                    required
                    value={nickname}
                    onChange={(e) => setNickname(e.target.value)}
                    placeholder="Your name"
                    className="arcade-input mt-1.5 min-h-[44px] w-full rounded-[8px] px-3 text-[14px] font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                  />
                </label>

                <label className="block">
                  <span className="text-[12px] font-bold uppercase tracking-wider text-[var(--muted)]">
                    Room Code
                  </span>
                  <input
                    type="text"
                    maxLength={6}
                    required
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="ABC123"
                    className="arcade-input font-display mt-1.5 min-h-[48px] w-full rounded-[8px] px-3 text-[28px] uppercase tracking-[0.2em] tabular-nums text-[var(--money)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                  />
                </label>
              </form>
            </div>

            <button
              type="submit"
              form="join-room-form"
              disabled={!connected}
              className="arcade-btn-neutral mt-5 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] px-4 text-[16px] font-bold transition disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Users className="h-5 w-5" /> Join Room
            </button>
          </section>
        </div>
      </div>
    );
  }

  // --- LOBBY VIEW ---
  if (snapshot.phase === 'lobby') {
    const isHost = Boolean(me?.isHost);
    const requiredHeroes = snapshot.players.length * snapshot.settings.slotsPerPlayer;
    const enoughHeroes = snapshot.poolSize >= requiredHeroes;
    const maxSlotsPossible =
      snapshot.players.length > 0 ? Math.floor(snapshot.poolSize / snapshot.players.length) : 0;
    const activeMode: CollectionMode =
      snapshot.settings.collectionMode ??
      (snapshot.settings.universes.length === 1 ? snapshot.settings.universes[0] : 'mixed');

    return (
      <div className="mx-auto max-w-5xl px-4 py-4 text-[var(--text)]">
        {/* Top Lobby Bar with ALWAYS-VISIBLE Start Auction */}
        <div className="arcade-panel mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[16px] p-4">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <div className="text-[12px] font-bold uppercase tracking-wider text-[var(--muted)]">
                Room Code
              </div>
              <div className="font-display text-[40px] leading-none tracking-widest tabular-nums text-[var(--money)]">
                {snapshot.code}
              </div>
            </div>
            <button
              type="button"
              onClick={copyInvite}
              className="arcade-chip inline-flex min-h-[44px] items-center gap-1.5 rounded-[8px] px-3 text-[14px] font-bold text-[var(--text)] transition hover:bg-[var(--primary)] hover:text-[var(--primary-text)]"
            >
              {copied ? <Check className="h-4 w-4 text-[var(--lead)]" /> : <Copy className="h-4 w-4" />}
              <span>{copied ? 'Copied' : 'Copy Link'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isHost ? (
              <button
                type="button"
                disabled={snapshot.players.length < 2 || !enoughHeroes}
                onClick={handleStart}
                className="arcade-btn-primary inline-flex min-h-[48px] items-center gap-2 rounded-[12px] px-5 text-[16px] font-bold transition disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Gavel className="h-5 w-5" /> Start Auction
              </button>
            ) : (
              <button
                type="button"
                onClick={() => socketRef.current?.emit('room:toggle-ready', {})}
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-[12px] border-2 px-4 text-[14px] font-bold transition ${
                  me?.isReady
                    ? 'border-[var(--border)] bg-[var(--lead)] text-[var(--lead-text)]'
                    : 'arcade-chip hover:bg-[var(--surface-deep)]'
                }`}
              >
                {me?.isReady ? 'Ready' : 'Mark Ready'}
              </button>
            )}

            <button
              type="button"
              onClick={handleLeave}
              className="arcade-btn-neutral inline-flex min-h-[44px] items-center gap-1.5 rounded-[8px] px-3 text-[14px] font-bold transition"
            >
              <LogOut className="h-4 w-4" /> Leave
            </button>
          </div>
        </div>

        {error && (
          <div className="mb-4 rounded-[12px] border-2 border-[var(--border)] bg-[var(--urgent)] px-4 py-2.5 text-[14px] font-bold text-[var(--urgent-text)]">
            {error}
          </div>
        )}

        {!enoughHeroes && (
          <div className="mb-4 rounded-[12px] border-2 border-[var(--border)] bg-[var(--urgent)] px-4 py-2.5 text-[14px] font-bold text-[var(--urgent-text)]">
            Not enough cards: need {requiredHeroes} ({snapshot.players.length} ×{' '}
            {snapshot.settings.slotsPerPlayer}), pool has {snapshot.poolSize}. Max slots:{' '}
            <strong>{maxSlotsPossible}</strong>.
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
          {/* Players Panel */}
          <section className="arcade-panel rounded-[16px] p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-[28px] leading-none text-[var(--text)]">Players</h2>
                <span className="arcade-chip rounded-[8px] px-2 py-0.5 text-[12px] font-bold tabular-nums text-[var(--muted)]">
                  {snapshot.players.length}/{snapshot.settings.maxPlayers}
                </span>
              </div>
              {isHost && snapshot.players.length < snapshot.settings.maxPlayers && (
                <button
                  type="button"
                  onClick={() => socketRef.current?.emit('room:add-bot', {})}
                  className="arcade-chip inline-flex min-h-[44px] items-center gap-1.5 rounded-[8px] px-3 text-[14px] font-bold text-[var(--text)] transition hover:bg-[var(--primary)] hover:text-[var(--primary-text)]"
                >
                  <Bot className="h-4 w-4" /> Add Bot
                </button>
              )}
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              {snapshot.players.map((p) => (
                <div
                  key={p.id}
                  className="arcade-panel-deep flex min-h-[56px] items-center justify-between gap-2 rounded-[10px] px-3 py-2"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="font-display flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border-2 border-[var(--border)] text-[16px] text-[#0E0524]"
                      style={{ backgroundColor: p.color }}
                    >
                      {p.isBot ? <Bot className="h-4 w-4" /> : p.nickname[0].toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 truncate text-[14px] font-bold text-[var(--text)]">
                        <span className="truncate">{p.nickname}</span>
                        {p.isHost && <Crown className="h-3.5 w-3.5 shrink-0 text-[var(--money)]" />}
                        {p.isBot && (
                          <span className="rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-1.5 text-[11px] font-bold text-[var(--muted)]">
                            Bot
                          </span>
                        )}
                      </div>
                      <div className="text-[12px] font-semibold text-[var(--muted)]">
                        {p.connected ? (p.isReady ? 'Ready' : 'Waiting') : 'Away'}
                      </div>
                    </div>
                  </div>

                  {isHost && p.isBot && (
                    <button
                      type="button"
                      onClick={() => socketRef.current?.emit('room:remove-bot', { botId: p.id })}
                      aria-label={`Remove ${p.nickname}`}
                      className="inline-flex h-11 w-11 items-center justify-center rounded-[8px] text-[var(--muted)] transition hover:bg-[var(--urgent)] hover:text-[var(--urgent-text)]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Single Clean Settings Panel */}
          <section className="arcade-panel rounded-[16px] p-4">
            <div className="mb-3 flex items-baseline justify-between gap-2">
              <h2 className="font-display text-[28px] leading-none text-[var(--text)]">Settings</h2>
              <span className="text-[12px] font-bold text-[var(--muted)]">
                {isHost ? 'Host controls' : 'Read only'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label>
                <span className="text-[12px] font-bold text-[var(--muted)]">Players (2–10)</span>
                <input
                  type="number"
                  min={2}
                  max={10}
                  disabled={!isHost}
                  value={snapshot.settings.maxPlayers}
                  onChange={(e) => updateSettings({ maxPlayers: Number(e.target.value) })}
                  className="arcade-input mt-1 min-h-[44px] w-full rounded-[8px] px-2.5 text-[14px] font-semibold tabular-nums disabled:opacity-55"
                />
              </label>
              <label>
                <span className="text-[12px] font-bold text-[var(--muted)]">Slots (2–10)</span>
                <input
                  type="number"
                  min={2}
                  max={10}
                  disabled={!isHost}
                  value={snapshot.settings.slotsPerPlayer}
                  onChange={(e) => updateSettings({ slotsPerPlayer: Number(e.target.value) })}
                  className="arcade-input mt-1 min-h-[44px] w-full rounded-[8px] px-2.5 text-[14px] font-semibold tabular-nums disabled:opacity-55"
                />
              </label>
              <label>
                <span className="text-[12px] font-bold text-[var(--muted)]">Skips (1–10)</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  disabled={!isHost}
                  value={snapshot.settings.skipsPerPlayer}
                  onChange={(e) => updateSettings({ skipsPerPlayer: Number(e.target.value) })}
                  className="arcade-input mt-1 min-h-[44px] w-full rounded-[8px] px-2.5 text-[14px] font-semibold tabular-nums disabled:opacity-55"
                />
              </label>
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-bold text-[var(--muted)]">
                    Turn timer: {snapshot.settings.turnTimerEnabled ? `${snapshot.settings.decisionTimeSeconds}s` : 'Off'}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-label="Turn timer"
                    aria-checked={snapshot.settings.turnTimerEnabled}
                    disabled={!isHost}
                    onClick={() => updateSettings({ turnTimerEnabled: !snapshot.settings.turnTimerEnabled })}
                    className={`min-h-[44px] min-w-[56px] rounded-[8px] border-2 px-3 text-[12px] font-bold transition ${
                      snapshot.settings.turnTimerEnabled
                        ? 'border-[var(--border)] bg-[var(--lead)] text-[var(--lead-text)]'
                        : 'border-[var(--border)] bg-[var(--surface-deep)] text-[var(--muted)]'
                    } disabled:cursor-default disabled:opacity-60`}
                  >
                    {snapshot.settings.turnTimerEnabled ? 'On' : 'Off'}
                  </button>
                </div>
                {snapshot.settings.turnTimerEnabled && (
                  <input
                    type="number"
                    aria-label="Decision time"
                    min={20}
                    max={60}
                    step={5}
                    disabled={!isHost}
                    value={snapshot.settings.decisionTimeSeconds}
                    onChange={(e) => updateSettings({ decisionTimeSeconds: Number(e.target.value) })}
                    className="arcade-input mt-1 min-h-[44px] w-full rounded-[8px] px-2.5 text-[14px] font-semibold tabular-nums disabled:opacity-55"
                  />
                )}
              </div>
            </div>

            <div className="mt-4">
              <div className="mb-2 flex items-center justify-between text-[12px] font-bold text-[var(--muted)]">
                <span>Collection</span>
                <span className="tabular-nums text-[var(--text)]">{snapshot.poolSize} cards</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {ALL_UNIVERSES.map((u) => (
                  <CollectionTile
                    key={u}
                    universe={u}
                    selected={activeMode === u}
                    disabled={!isHost}
                    onClick={() => selectCollectionMode(u)}
                  />
                ))}

                <button
                  type="button"
                  disabled={!isHost}
                  onClick={() => selectCollectionMode('mixed')}
                  className={`flex min-h-[48px] items-center gap-2 rounded-[10px] border-2 p-1.5 text-left transition ${
                    activeMode === 'mixed'
                      ? 'border-[var(--border)] bg-[var(--primary)] text-[var(--primary-text)] shadow-[var(--arcade-shadow-sm)]'
                      : 'border-[var(--border)] bg-[var(--surface-deep)] text-[var(--text)] hover:bg-[var(--surface)]'
                  } disabled:cursor-default`}
                >
                  <CoverEmblem />
                  <div className="min-w-0 leading-tight">
                    <div className="truncate text-[12px] font-bold">Mixed</div>
                    <div
                      className={`text-[12px] ${
                        activeMode === 'mixed' ? 'text-[var(--primary-text)]/80' : 'text-[var(--muted)]'
                      }`}
                    >
                      Custom set
                    </div>
                  </div>
                </button>
              </div>

              {activeMode === 'mixed' && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {ALL_UNIVERSES.map((u) => {
                    const active = snapshot.settings.universes.includes(u);
                    return (
                      <button
                        key={u}
                        type="button"
                        disabled={!isHost}
                        onClick={() => toggleUniverse(u)}
                        className={`min-h-[44px] rounded-[8px] border-2 px-3 text-[12px] font-bold transition ${
                          active
                            ? 'border-[var(--border)] bg-[var(--primary)] text-[var(--primary-text)]'
                            : 'border-[var(--border)] bg-[var(--surface-deep)] text-[var(--muted)]'
                        } disabled:cursor-default`}
                      >
                        {UNIVERSE_META[u].label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="arcade-panel-deep mt-3 space-y-2.5 rounded-[10px] p-3 text-[12px]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[var(--muted)]">Budget ($50–$1000)</span>
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-[var(--money)]">$</span>
                  <input
                    type="number"
                    aria-label="Lobby budget per player"
                    min={MIN_BUDGET_PER_PLAYER}
                    max={MAX_BUDGET_PER_PLAYER}
                    step={BUDGET_STEP}
                    disabled={!isHost}
                    value={snapshot.settings.budgetPerPlayer}
                    onChange={(e) => {
                      const raw = Number(e.target.value);
                      if (!Number.isFinite(raw)) return;
                      const snapped = Math.max(
                        MIN_BUDGET_PER_PLAYER,
                        Math.min(MAX_BUDGET_PER_PLAYER, Math.round(raw / BUDGET_STEP) * BUDGET_STEP)
                      );
                      updateSettings({ budgetPerPlayer: snapped });
                    }}
                    className="min-h-[36px] w-24 rounded-[8px] border-2 border-[var(--border)] bg-[var(--surface)] px-2 text-right text-[14px] font-bold tabular-nums text-[var(--money)] disabled:opacity-55"
                  />
                </div>
              </div>
              <input
                type="range"
                aria-label="Lobby budget slider"
                min={MIN_BUDGET_PER_PLAYER}
                max={MAX_BUDGET_PER_PLAYER}
                step={BUDGET_STEP}
                disabled={!isHost}
                value={snapshot.settings.budgetPerPlayer}
                onChange={(e) => updateSettings({ budgetPerPlayer: Number(e.target.value) })}
                className="h-2 w-full cursor-pointer accent-[var(--primary)] disabled:cursor-default disabled:opacity-55"
              />
              <div className="flex items-center justify-between pt-1">
                <span className="font-bold text-[var(--muted)]">
                  Battle Luck:{' '}
                  <span className="text-[var(--text)]">
                    {snapshot.settings.luckEnabled ? 'On (±10%)' : 'Off'}
                  </span>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={snapshot.settings.luckEnabled}
                    disabled={!isHost}
                    onClick={() => updateSettings({ luckEnabled: !snapshot.settings.luckEnabled })}
                    className={`min-h-[44px] min-w-[64px] rounded-[8px] border-2 px-3 text-[12px] font-bold transition ${
                      snapshot.settings.luckEnabled
                        ? 'border-[var(--border)] bg-[var(--lead)] text-[var(--lead-text)]'
                        : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]'
                    } disabled:cursor-default disabled:opacity-60`}
                  >
                    {snapshot.settings.luckEnabled ? 'On' : 'Off'}
                  </button>
                  <span className="tabular-nums text-[var(--muted)]">{snapshot.utcDate}</span>
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    );
  }

  // --- BATTLE ANIMATION & RESULTS VIEW ---
  if (snapshot.phase === 'battle' && snapshot.battleResults) {
    if (!showingResults) {
      return (
        <BattleSequence
          key={`${snapshot.battleResults.battleId}-${replayKey}`}
          results={snapshot.battleResults}
          myPlayerId={session.playerId}
          onFinish={finishBattlePlayback}
        />
      );
    }
    return (
      <ResultsPage
        results={snapshot.battleResults}
        myPlayerId={session.playerId}
        isHost={Boolean(me?.isHost)}
        onRematch={handleRematch}
        onEndGame={handleEndGame}
        onBackToRooms={handleLeave}
        onWatchReplay={handleWatchReplay}
      />
    );
  }

  // --- LIVE AUCTION VIEW ---
  const auction = snapshot.auction;
  if (!auction || !me) return null;

  return (
    <AuctionStage
      snapshot={snapshot}
      me={me}
      nowMs={nowMs}
      clockOffset={clockOffset}
      error={error}
      onBid={handleBid}
      onSkip={handleSkip}
      onHostPass={handleHostPass}
      onLeave={handleLeave}
      pendingAction={pendingAction}
    />
  );
}
