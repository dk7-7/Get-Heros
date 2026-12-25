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
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] border border-white/10 bg-[#0B0D12]"
      style={{
        backgroundImage:
          'repeating-linear-gradient(45deg, rgba(255,255,255,0.03) 0, rgba(255,255,255,0.03) 2px, transparent 2px, transparent 8px)',
      }}
      aria-hidden="true"
    >
      <svg width="22" height="22" viewBox="0 0 48 48" fill="none">
        <circle cx="24" cy="24" r="19" stroke="#A3ABBA" strokeOpacity="0.45" strokeWidth="2" />
        <polygon
          points="24,11 27,20 36,20 29,26 31.5,35 24,29.5 16.5,35 19,26 12,20 21,20"
          stroke="#F4F6FA"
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
      className={`flex min-h-[48px] items-center gap-2 rounded-[8px] border p-1.5 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FFC53D] ${
        selected
          ? 'border-[#F4F6FA]/70 bg-white/10'
          : 'border-white/10 bg-[#0B0D12] hover:border-white/20'
      } disabled:cursor-default`}
    >
      {src && !imgFailed ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="h-9 w-9 shrink-0 rounded-[8px] bg-[#151922] object-cover object-top"
        />
      ) : (
        <CoverEmblem />
      )}
      <div className="min-w-0 leading-tight">
        <div className="truncate text-[12px] font-semibold text-[#F4F6FA]">{meta.label}</div>
        <div className="text-[12px] tabular-nums text-[#A3ABBA]">{meta.count} cards</div>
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

    socket.on('auction:tick', (payload: { endsAt: number; serverTime: number }) => {
      setClockOffset(payload.serverTime - Date.now());
      setSnapshot((prev) =>
        prev && prev.auction ? { ...prev, auction: { ...prev.auction, endsAt: payload.endsAt } } : prev
      );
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

  // Tick local animation clock for smooth timer bar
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
    if (!snapshot) return;
    const url = `${window.location.origin}/room/${snapshot.code}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  // --- ENTRY VIEW (Create or Join) ---
  if (!snapshot || !session) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8 text-[#F4F6FA]">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-[40px] leading-none tracking-wide text-[#F4F6FA]">
              Multiplayer Rooms
            </h1>
            <p className="mt-1 text-[14px] text-[#A3ABBA]">
              Live auctions for 2–10 players across {ALL_UNIVERSES.length} collections.
            </p>
          </div>
          <span
            className={`inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-white/10 bg-[#151922] px-3 text-[12px] font-semibold ${
              connected ? 'text-[#F4F6FA]' : 'text-[#D62F35]'
            }`}
          >
            {connected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            {connected ? 'Server Online' : 'Connecting...'}
          </span>
        </div>

        {error && (
          <div className="mb-4 rounded-[12px] border border-[#D62F35]/60 bg-[#D62F35]/15 px-4 py-3 text-[14px] font-medium text-[#F4F6FA]">
            {error}
          </div>
        )}

        {rejoinCandidate && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-[#FFC53D]/40 bg-[#151922] p-5">
            <div>
              <div className="font-display text-[24px] leading-none tracking-wide text-[#F4F6FA]">
                Rejoin Room {rejoinCandidate.code}
              </div>
              <p className="mt-1 text-[14px] text-[#A3ABBA]">
                Saved seat for <span className="font-semibold text-[#F4F6FA]">{rejoinCandidate.nickname}</span>
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!connected || rejoining}
                onClick={handleRejoin}
                className="min-h-[44px] rounded-[8px] bg-[#FFC53D] px-5 text-[14px] font-bold text-[#0B0D12] transition hover:bg-[#ffd262] disabled:opacity-50"
              >
                {rejoining ? 'Rejoining...' : 'Rejoin game'}
              </button>
              <button
                type="button"
                onClick={() => {
                  removeMpSession(rejoinCandidate.code);
                  setRejoinCandidate(null);
                }}
                className="min-h-[44px] rounded-[8px] border border-white/15 bg-[#0B0D12] px-4 text-[14px] font-semibold text-[#A3ABBA] transition hover:text-[#F4F6FA]"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          {/* Create Room */}
          <section className="rounded-[16px] border border-white/10 bg-[#151922] p-6">
            <h2 className="font-display text-[28px] leading-none tracking-wide text-[#F4F6FA]">
              Create a Room
            </h2>
            <p className="mt-1 text-[14px] text-[#A3ABBA]">
              Get a 6-character code and host controls.
            </p>

            <form onSubmit={handleCreate} className="mt-5 space-y-4">
              <label className="block">
                <span className="text-[12px] font-semibold uppercase tracking-wider text-[#A3ABBA]">
                  Nickname
                </span>
                <input
                  type="text"
                  maxLength={18}
                  required
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder="Your name"
                  className="mt-1.5 min-h-[44px] w-full rounded-[8px] border border-white/15 bg-[#0B0D12] px-3 text-[14px] text-[#F4F6FA] placeholder-[#A3ABBA]/60 focus:border-white/40 focus:outline-none"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-[12px] font-semibold uppercase tracking-wider text-[#A3ABBA]">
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
                    className="mt-1.5 min-h-[44px] w-full rounded-[8px] border border-white/15 bg-[#0B0D12] px-3 text-[14px] tabular-nums text-[#F4F6FA] focus:border-white/40 focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-[12px] font-semibold uppercase tracking-wider text-[#A3ABBA]">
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
                    className="mt-1.5 min-h-[44px] w-full rounded-[8px] border border-white/15 bg-[#0B0D12] px-3 text-[14px] tabular-nums text-[#F4F6FA] focus:border-white/40 focus:outline-none"
                  />
                </label>
              </div>

              <div className="space-y-3 rounded-[10px] border border-white/10 bg-[#0B0D12] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-semibold uppercase tracking-wider text-[#A3ABBA]">
                    Budget / Player
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[14px] font-semibold text-[#FFC53D]">$</span>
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
                      className="min-h-[38px] w-24 rounded-[8px] border border-white/15 bg-[#151922] px-2.5 text-right text-[14px] font-semibold tabular-nums text-[#FFC53D] focus:border-white/40 focus:outline-none"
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
                  className="h-2 w-full cursor-pointer accent-[#FFC53D]"
                />
                <div className="flex items-center justify-between pt-1">
                  <div>
                    <div className="text-[12px] font-semibold uppercase tracking-wider text-[#A3ABBA]">
                      Bid Timer
                    </div>
                    <div className="text-[12px] text-[#A3ABBA]">
                      {draftSettings.timerEnabled
                        ? `On (${draftSettings.bidTimerSeconds}s per lot)`
                        : 'Off (no countdown)'}
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={draftSettings.timerEnabled}
                    onClick={() =>
                      setDraftSettings((s) => ({ ...s, timerEnabled: !s.timerEnabled }))
                    }
                    className={`min-h-[38px] min-w-[68px] rounded-[8px] border px-3 text-[12px] font-semibold transition ${
                      draftSettings.timerEnabled
                        ? 'border-[#FFC53D]/60 bg-[#FFC53D]/20 text-[#FFC53D]'
                        : 'border-white/15 bg-[#151922] text-[#A3ABBA]'
                    }`}
                  >
                    {draftSettings.timerEnabled ? 'On' : 'Off'}
                  </button>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <div>
                    <div className="text-[12px] font-semibold uppercase tracking-wider text-[#A3ABBA]">
                      Battle Luck
                    </div>
                    <div className="text-[12px] text-[#A3ABBA]">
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
                    className={`min-h-[38px] min-w-[68px] rounded-[8px] border px-3 text-[12px] font-semibold transition ${
                      draftSettings.luckEnabled
                        ? 'border-[#FFC53D]/60 bg-[#FFC53D]/20 text-[#FFC53D]'
                        : 'border-white/15 bg-[#151922] text-[#A3ABBA]'
                    }`}
                  >
                    {draftSettings.luckEnabled ? 'On' : 'Off'}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={!connected}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-[#D62F35] px-4 text-[16px] font-semibold text-[#F4F6FA] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FFC53D]"
              >
                <Plus className="h-5 w-5" /> Create Room
              </button>
            </form>
          </section>

          {/* Join Room */}
          <section className="flex flex-col justify-between rounded-[16px] border border-white/10 bg-[#151922] p-6">
            <div>
              <h2 className="font-display text-[28px] leading-none tracking-wide text-[#F4F6FA]">
                Join with Code
              </h2>
              <p className="mt-1 text-[14px] text-[#A3ABBA]">
                Enter the 6-character code from your host.
              </p>

              <form onSubmit={handleJoin} id="join-room-form" className="mt-5 space-y-4">
                <label className="block">
                  <span className="text-[12px] font-semibold uppercase tracking-wider text-[#A3ABBA]">
                    Nickname
                  </span>
                  <input
                    type="text"
                    maxLength={18}
                    required
                    value={nickname}
                    onChange={(e) => setNickname(e.target.value)}
                    placeholder="Your name"
                    className="mt-1.5 min-h-[44px] w-full rounded-[8px] border border-white/15 bg-[#0B0D12] px-3 text-[14px] text-[#F4F6FA] placeholder-[#A3ABBA]/60 focus:border-white/40 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-[12px] font-semibold uppercase tracking-wider text-[#A3ABBA]">
                    Room Code
                  </span>
                  <input
                    type="text"
                    maxLength={6}
                    required
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="ABC123"
                    className="font-display mt-1.5 min-h-[48px] w-full rounded-[8px] border border-white/15 bg-[#0B0D12] px-3 text-[28px] uppercase tracking-[0.2em] tabular-nums text-[#FFC53D] placeholder-[#A3ABBA]/40 focus:border-white/40 focus:outline-none"
                  />
                </label>
              </form>
            </div>

            <button
              type="submit"
              form="join-room-form"
              disabled={!connected}
              className="mt-5 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] border border-white/15 bg-[#0B0D12] px-4 text-[16px] font-semibold text-[#F4F6FA] transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FFC53D]"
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
      <div className="mx-auto max-w-5xl px-4 py-4 text-[#F4F6FA]">
        {/* Top Lobby Bar with ALWAYS-VISIBLE Start Auction */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-white/10 bg-[#151922] p-4">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <div className="text-[12px] font-semibold uppercase tracking-wider text-[#A3ABBA]">
                Room Code
              </div>
              <div className="font-display text-[40px] leading-none tracking-widest tabular-nums text-[#FFC53D]">
                {snapshot.code}
              </div>
            </div>
            <button
              type="button"
              onClick={copyInvite}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[8px] border border-white/15 bg-[#0B0D12] px-3 text-[14px] font-semibold text-[#F4F6FA] transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FFC53D]"
            >
              {copied ? <Check className="h-4 w-4 text-[#FFC53D]" /> : <Copy className="h-4 w-4" />}
              <span>{copied ? 'Copied' : 'Copy Link'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isHost ? (
              <button
                type="button"
                disabled={snapshot.players.length < 2 || !enoughHeroes}
                onClick={handleStart}
                className="inline-flex min-h-[48px] items-center gap-2 rounded-[12px] bg-[#D62F35] px-5 text-[16px] font-semibold text-[#F4F6FA] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FFC53D]"
              >
                <Gavel className="h-5 w-5" /> Start Auction
              </button>
            ) : (
              <button
                type="button"
                onClick={() => socketRef.current?.emit('room:toggle-ready', {})}
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-[12px] border px-4 text-[14px] font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FFC53D] ${
                  me?.isReady
                    ? 'border-[#FFC53D]/60 bg-[#FFC53D]/15 text-[#FFC53D]'
                    : 'border-white/15 bg-[#0B0D12] text-[#F4F6FA] hover:bg-white/10'
                }`}
              >
                {me?.isReady ? 'Ready' : 'Mark Ready'}
              </button>
            )}

            <button
              type="button"
              onClick={handleLeave}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[8px] border border-white/10 bg-transparent px-3 text-[14px] font-semibold text-[#A3ABBA] transition hover:border-white/20 hover:text-[#F4F6FA] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FFC53D]"
            >
              <LogOut className="h-4 w-4" /> Leave
            </button>
          </div>
        </div>

        {error && (
          <div className="mb-4 rounded-[12px] border border-[#D62F35]/60 bg-[#D62F35]/15 px-4 py-2.5 text-[14px] font-medium text-[#F4F6FA]">
            {error}
          </div>
        )}

        {!enoughHeroes && (
          <div className="mb-4 rounded-[12px] border border-[#D62F35]/60 bg-[#D62F35]/15 px-4 py-2.5 text-[14px] font-medium text-[#F4F6FA]">
            Not enough cards: need {requiredHeroes} ({snapshot.players.length} ×{' '}
            {snapshot.settings.slotsPerPlayer}), pool has {snapshot.poolSize}. Max slots:{' '}
            <strong>{maxSlotsPossible}</strong>.
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
          {/* Players Panel */}
          <section className="rounded-[16px] border border-white/10 bg-[#151922] p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-[28px] leading-none text-[#F4F6FA]">Players</h2>
                <span className="rounded-[8px] border border-white/10 bg-[#0B0D12] px-2 py-0.5 text-[12px] font-semibold tabular-nums text-[#A3ABBA]">
                  {snapshot.players.length}/{snapshot.settings.maxPlayers}
                </span>
              </div>
              {isHost && snapshot.players.length < snapshot.settings.maxPlayers && (
                <button
                  type="button"
                  onClick={() => socketRef.current?.emit('room:add-bot', {})}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[8px] border border-white/15 bg-[#0B0D12] px-3 text-[14px] font-semibold text-[#F4F6FA] transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FFC53D]"
                >
                  <Bot className="h-4 w-4" /> Add Bot
                </button>
              )}
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              {snapshot.players.map((p) => (
                <div
                  key={p.id}
                  className="flex min-h-[56px] items-center justify-between gap-2 rounded-[8px] border border-white/10 bg-[#0B0D12] px-3 py-2"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] font-display text-[16px] text-[#0B0D12]"
                      style={{ backgroundColor: p.color }}
                    >
                      {p.isBot ? <Bot className="h-4 w-4" /> : p.nickname[0].toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 truncate text-[14px] font-semibold text-[#F4F6FA]">
                        <span className="truncate">{p.nickname}</span>
                        {p.isHost && <Crown className="h-3.5 w-3.5 shrink-0 text-[#FFC53D]" />}
                        {p.isBot && (
                          <span className="rounded-[8px] border border-white/15 px-1.5 text-[12px] font-medium text-[#A3ABBA]">
                            Bot
                          </span>
                        )}
                      </div>
                      <div className="text-[12px] text-[#A3ABBA]">
                        {p.connected ? (p.isReady ? 'Ready' : 'Waiting') : 'Away'}
                      </div>
                    </div>
                  </div>

                  {isHost && p.isBot && (
                    <button
                      type="button"
                      onClick={() => socketRef.current?.emit('room:remove-bot', { botId: p.id })}
                      aria-label={`Remove ${p.nickname}`}
                      className="inline-flex h-11 w-11 items-center justify-center rounded-[8px] text-[#A3ABBA] transition hover:bg-[#D62F35]/20 hover:text-[#F4F6FA]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Single Clean Settings Panel */}
          <section className="rounded-[16px] border border-white/10 bg-[#151922] p-4">
            <div className="mb-3 flex items-baseline justify-between gap-2">
              <h2 className="font-display text-[28px] leading-none text-[#F4F6FA]">Settings</h2>
              <span className="text-[12px] text-[#A3ABBA]">
                {isHost ? 'Host controls' : 'Read only'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label>
                <span className="text-[12px] font-semibold text-[#A3ABBA]">Players (2–10)</span>
                <input
                  type="number"
                  min={2}
                  max={10}
                  disabled={!isHost}
                  value={snapshot.settings.maxPlayers}
                  onChange={(e) => updateSettings({ maxPlayers: Number(e.target.value) })}
                  className="mt-1 min-h-[44px] w-full rounded-[8px] border border-white/15 bg-[#0B0D12] px-2.5 text-[14px] tabular-nums text-[#F4F6FA] disabled:opacity-55"
                />
              </label>
              <label>
                <span className="text-[12px] font-semibold text-[#A3ABBA]">Slots (2–10)</span>
                <input
                  type="number"
                  min={2}
                  max={10}
                  disabled={!isHost}
                  value={snapshot.settings.slotsPerPlayer}
                  onChange={(e) => updateSettings({ slotsPerPlayer: Number(e.target.value) })}
                  className="mt-1 min-h-[44px] w-full rounded-[8px] border border-white/15 bg-[#0B0D12] px-2.5 text-[14px] tabular-nums text-[#F4F6FA] disabled:opacity-55"
                />
              </label>
              <label>
                <span className="text-[12px] font-semibold text-[#A3ABBA]">Skips (1–10)</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  disabled={!isHost}
                  value={snapshot.settings.skipsPerPlayer}
                  onChange={(e) => updateSettings({ skipsPerPlayer: Number(e.target.value) })}
                  className="mt-1 min-h-[44px] w-full rounded-[8px] border border-white/15 bg-[#0B0D12] px-2.5 text-[14px] tabular-nums text-[#F4F6FA] disabled:opacity-55"
                />
              </label>
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-semibold text-[#A3ABBA]">
                    Timer {snapshot.settings.timerEnabled ? '(10–60s)' : '(Off)'}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-label="Toggle bid timer"
                    aria-checked={snapshot.settings.timerEnabled}
                    disabled={!isHost}
                    onClick={() => updateSettings({ timerEnabled: !snapshot.settings.timerEnabled })}
                    className={`rounded-[6px] border px-2 py-0.5 text-[11px] font-semibold transition ${
                      snapshot.settings.timerEnabled
                        ? 'border-[#FFC53D]/60 bg-[#FFC53D]/20 text-[#FFC53D]'
                        : 'border-white/15 bg-[#0B0D12] text-[#A3ABBA]'
                    } disabled:cursor-default disabled:opacity-60`}
                  >
                    {snapshot.settings.timerEnabled ? 'On' : 'Off'}
                  </button>
                </div>
                <input
                  type="number"
                  aria-label="Timer seconds"
                  min={10}
                  max={60}
                  disabled={!isHost || !snapshot.settings.timerEnabled}
                  value={snapshot.settings.bidTimerSeconds}
                  onChange={(e) => updateSettings({ bidTimerSeconds: Number(e.target.value) })}
                  className="mt-1 min-h-[44px] w-full rounded-[8px] border border-white/15 bg-[#0B0D12] px-2.5 text-[14px] tabular-nums text-[#F4F6FA] disabled:opacity-45"
                />
              </div>
            </div>

            <div className="mt-4">
              <div className="mb-2 flex items-center justify-between text-[12px] font-semibold text-[#A3ABBA]">
                <span>Collection</span>
                <span className="tabular-nums text-[#F4F6FA]">{snapshot.poolSize} cards</span>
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
                  className={`flex min-h-[48px] items-center gap-2 rounded-[8px] border p-1.5 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FFC53D] ${
                    activeMode === 'mixed'
                      ? 'border-[#F4F6FA]/70 bg-white/10'
                      : 'border-white/10 bg-[#0B0D12] hover:border-white/20'
                  } disabled:cursor-default`}
                >
                  <CoverEmblem />
                  <div className="min-w-0 leading-tight">
                    <div className="truncate text-[12px] font-semibold text-[#F4F6FA]">Mixed</div>
                    <div className="text-[12px] text-[#A3ABBA]">Custom set</div>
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
                        className={`min-h-[44px] rounded-[8px] border px-3 text-[12px] font-semibold transition ${
                          active
                            ? 'border-white/40 bg-white/15 text-[#F4F6FA]'
                            : 'border-white/10 bg-[#0B0D12] text-[#A3ABBA]'
                        } disabled:cursor-default`}
                      >
                        {UNIVERSE_META[u].label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="mt-3 space-y-2.5 rounded-[8px] border border-white/10 bg-[#0B0D12] p-3 text-[12px]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[#A3ABBA]">Budget ($50–$1000)</span>
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold text-[#FFC53D]">$</span>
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
                    className="min-h-[36px] w-24 rounded-[8px] border border-white/15 bg-[#151922] px-2 text-right text-[14px] font-semibold tabular-nums text-[#FFC53D] disabled:opacity-55"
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
                className="h-2 w-full cursor-pointer accent-[#FFC53D] disabled:cursor-default disabled:opacity-55"
              />
              <div className="flex items-center justify-between pt-1">
                <span className="font-semibold text-[#A3ABBA]">
                  Battle Luck:{' '}
                  <span className="text-[#F4F6FA]">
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
                    className={`min-h-[36px] min-w-[64px] rounded-[8px] border px-3 text-[12px] font-semibold transition ${
                      snapshot.settings.luckEnabled
                        ? 'border-[#FFC53D]/60 bg-[#FFC53D]/20 text-[#FFC53D]'
                        : 'border-white/15 bg-[#151922] text-[#A3ABBA]'
                    } disabled:cursor-default disabled:opacity-60`}
                  >
                    {snapshot.settings.luckEnabled ? 'On' : 'Off'}
                  </button>
                  <span className="tabular-nums text-[#A3ABBA]">{snapshot.utcDate}</span>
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
      onLeave={handleLeave}
      pendingAction={pendingAction}
    />
  );
}
