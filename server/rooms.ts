import { auctionDeck } from './auction-deck';
import { getHeroImage } from '../shared/image-manifest';
import { randomBytes, randomInt } from 'node:crypto';
import type { Server } from 'socket.io';
import {
  ALL_HUMANS_AWAY_TTL_MS,
  IDLE_PASS_AFTER_MS,
  IDLE_ROOM_TTL_MS,
  calculateInitialBudget,
  calculateMaxBid,
  canStillBid,
  computeTurnOrder,
  enrichHeroWithDailyPower,
  getUtcDateString,
  isPlayerEligible,
  isTurnEligible,
  pickNextOpener,
  pickNextTurnPlayer,
  runRoundRobinBattle,
  sanitizeNickname,
  sanitizeRoomSettings,
  shouldCloseLotEarly,
  validateBid,
  validateSkipOrOut,
} from '../shared/rules';
import type {
  AuctionState,
  BattleResults,
  Hero,
  HeroWithDailyPower,
  LotResolution,
  RoomFeedItem,
  RoomPhase,
  RoomPlayer,
  RoomSettings,
  RoomSnapshot,
  Universe,
} from '../shared/types';
import { DEFAULT_ROOM_SETTINGS, PLAYER_COLORS } from '../shared/types';
import { BOT_NAMES, decideBotAction } from './bots';

const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const LOT_RESOLVE_PAUSE_MS = 1200;
const FIRST_OPENER_INTRO_MS = 1500;

interface InternalPlayer extends RoomPlayer {
  skipsLeft: number;
  sessionToken: string;
  socketId: string | null;
}

interface InternalRoom {
  code: string;
  phase: RoomPhase;
  settings: RoomSettings;
  utcDate: string;
  deck: HeroWithDailyPower[];
  shown: Set<string>;
  poolSize: number;
  players: InternalPlayer[];
  lastOpenerIndex: number;
  auction: AuctionState | null;
  battleResults: BattleResults | null;
  feed: RoomFeedItem[];
  lastActivityAt: number;
  isPaused: boolean;
  allHumansLeftAt: number | null;
  pausedTurnRemainingMs: number | null;
  pauseDeleteTimer: NodeJS.Timeout | null;
  turnTimer: NodeJS.Timeout | null;
  resolveTimer: NodeJS.Timeout | null;
  botTimer: NodeJS.Timeout | null;
}

export class RoomManager {
  private rooms = new Map<string, InternalRoom>();
  private socketToSession = new Map<string, { code: string; playerId: string }>();
  private cleanupInterval: NodeJS.Timeout;

  constructor(
    private io: Server,
    private getHeroPool: (universes: Universe[]) => Hero[],
    private randomIndex: (max: number) => number = (max) => randomInt(0, max)
  ) {
    this.cleanupInterval = setInterval(() => this.cleanupIdleRooms(), 60_000);
    this.cleanupInterval.unref?.();
  }

  destroy() {
    clearInterval(this.cleanupInterval);
    for (const room of this.rooms.values()) {
      this.clearRoomTimers(room);
      this.clearPauseTimer(room);
    }
    this.rooms.clear();
  }

  private generateCode(): string {
    for (let attempt = 0; attempt < 100; attempt++) {
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += ROOM_CODE_CHARS[Math.floor(Math.random() * ROOM_CODE_CHARS.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    return randomBytes(3).toString('hex').toUpperCase();
  }

  private makeToken(): string {
    return randomBytes(18).toString('hex');
  }

  private makeFeedItem(text: string, kind: RoomFeedItem['kind']): RoomFeedItem {
    return {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      ts: Date.now(),
      text,
      kind,
    };
  }

  private pushFeed(room: InternalRoom, text: string, kind: RoomFeedItem['kind']) {
    room.feed = [this.makeFeedItem(text, kind), ...room.feed].slice(0, 18);
  }

  private clearRoomTimers(room: InternalRoom) {
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = null;
    }
    if (room.resolveTimer) {
      clearTimeout(room.resolveTimer);
      room.resolveTimer = null;
    }
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
    }
  }

  private clearPauseTimer(room: InternalRoom) {
    if (room.pauseDeleteTimer) {
      clearTimeout(room.pauseDeleteTimer);
      room.pauseDeleteTimer = null;
    }
  }

  private toPublicPlayer(
    p: InternalPlayer,
    viewerId?: string,
    hideAuctionSecrets = false
  ): RoomPlayer {
    const { sessionToken: _t, socketId: _s, autoSkippedThisLot, ...visible } = p;
    const pub = { ...visible, skipsLeft: viewerId === p.id ? p.skipsLeft : null };
    if (!hideAuctionSecrets) return pub;

    return {
      ...pub,
      ...(viewerId === p.id && autoSkippedThisLot ? { autoSkippedThisLot: true } : {}),
      squad: p.squad.map((slot) => ({
        ...slot,
        hero: {
          ...slot.hero,
          stats: {
            intelligence: 0,
            strength: 0,
            speed: 0,
            durability: 0,
            power: 0,
            combat: 0,
          },
          basePower: 0,
          dailyModifier: 0,
          dailyPower: 0,
          suggestedPrice: 0,
        },
      })),
    };
  }

  public getSnapshot(room: InternalRoom, viewerId?: string): RoomSnapshot {
    const poolSize = this.getHeroPool(room.settings.universes).length;
    const hideAuctionSecrets = room.phase === 'bidding' || room.phase === 'lot-resolved';
    return {
      code: room.code,
      phase: room.phase,
      settings: room.settings,
      utcDate: room.utcDate,
      deckRemaining: room.deck.length,
      poolSize,
      players: room.players.map((p) => this.toPublicPlayer(p, viewerId, hideAuctionSecrets)),
      auction: room.auction,
      battleResults: room.battleResults,
      feed: room.feed,
      serverTime: Date.now(),
      isPaused: room.isPaused,
    };
  }

  private broadcastState(room: InternalRoom) {
    room.lastActivityAt = Date.now();
    const hideAuctionSecrets = room.phase === 'bidding' || room.phase === 'lot-resolved';
    if (!hideAuctionSecrets) {
      this.io.to(room.code).emit('room:state', this.getSnapshot(room));
      return;
    }
    for (const p of room.players) {
      if (!p.isBot && p.socketId) {
        this.io.to(p.socketId).emit('room:state', this.getSnapshot(room, p.id));
      }
    }
  }

  private findPlayerBySocket(socketId: string): { room: InternalRoom; player: InternalPlayer } | null {
    const sess = this.socketToSession.get(socketId);
    if (!sess) return null;
    const room = this.rooms.get(sess.code);
    if (!room) return null;
    const player = room.players.find((p) => p.id === sess.playerId);
    if (!player) return null;
    return { room, player };
  }

  createRoom(socketId: string, rawNickname: unknown, rawSettings?: Partial<RoomSettings>) {
    const nickRes = sanitizeNickname(rawNickname);
    if (!nickRes.ok) return { ok: false as const, error: nickRes.error };

    const settingsRes = sanitizeRoomSettings({
      ...DEFAULT_ROOM_SETTINGS,
      ...(rawSettings ?? {}),
    });
    if (!settingsRes.ok) return { ok: false as const, error: settingsRes.error };

    const code = this.generateCode();
    const playerId = `p_${randomBytes(6).toString('hex')}`;
    const sessionToken = this.makeToken();
    const utcDate = getUtcDateString();
    const settings = settingsRes.settings;

    const host: InternalPlayer = {
      id: playerId,
      nickname: nickRes.nickname,
      sessionToken,
      socketId,
      isHost: true,
      isBot: false,
      isReady: true,
      connected: true,
      disconnectedAt: null,
      budget: calculateInitialBudget(settings.budgetPerPlayer),
      skipsLeft: settings.skipsPerPlayer,
      squad: [],
      color: PLAYER_COLORS[0],
      hasBidThisLot: false,
      skippedThisLot: false,
    };

    const room: InternalRoom = {
      code,
      phase: 'lobby',
      settings,
      utcDate,
      deck: [],
      shown: new Set(),
      poolSize: this.getHeroPool(settings.universes).length,
      players: [host],
      lastOpenerIndex: -1,
      auction: null,
      battleResults: null,
      feed: [this.makeFeedItem(`${host.nickname} created room ${code}.`, 'system')],
      lastActivityAt: Date.now(),
      isPaused: false,
      allHumansLeftAt: null,
      pausedTurnRemainingMs: null,
      pauseDeleteTimer: null,
      turnTimer: null,
      resolveTimer: null,
      botTimer: null,
    };

    this.rooms.set(code, room);
    this.socketToSession.set(socketId, { code, playerId });

    return {
      ok: true as const,
      session: { code, playerId, sessionToken, nickname: host.nickname },
      snapshot: this.getSnapshot(room, playerId),
    };
  }

  joinRoom(socketId: string, rawCode: unknown, rawNickname: unknown) {
    const code = typeof rawCode === 'string' ? rawCode.trim().toUpperCase() : '';
    const room = this.rooms.get(code);
    if (!room) {
      return { ok: false as const, error: 'Room code not found.', code: 'INVALID_CODE' };
    }
    if (room.phase !== 'lobby') {
      return { ok: false as const, error: 'Game already started.', code: 'ALREADY_STARTED' };
    }
    if (room.players.length >= room.settings.maxPlayers) {
      return { ok: false as const, error: 'This room is full.', code: 'ROOM_FULL' };
    }

    const nickRes = sanitizeNickname(rawNickname);
    if (!nickRes.ok) return { ok: false as const, error: nickRes.error };

    const duplicate = room.players.some(
      (p) => p.nickname.toLowerCase() === nickRes.nickname.toLowerCase()
    );
    if (duplicate) {
      return {
        ok: false as const,
        error: `Nickname "${nickRes.nickname}" is already taken in this room.`,
        code: 'NICKNAME_TAKEN',
      };
    }

    const playerId = `p_${randomBytes(6).toString('hex')}`;
    const sessionToken = this.makeToken();
    const color = PLAYER_COLORS[room.players.length % PLAYER_COLORS.length];

    const player: InternalPlayer = {
      id: playerId,
      nickname: nickRes.nickname,
      sessionToken,
      socketId,
      isHost: false,
      isBot: false,
      isReady: false,
      connected: true,
      disconnectedAt: null,
      budget: calculateInitialBudget(room.settings.budgetPerPlayer),
      skipsLeft: room.settings.skipsPerPlayer,
      squad: [],
      color,
      hasBidThisLot: false,
      skippedThisLot: false,
    };

    room.players.push(player);
    this.socketToSession.set(socketId, { code, playerId });
    this.pushFeed(room, `${player.nickname} joined the lobby.`, 'system');
    this.broadcastState(room);

    return {
      ok: true as const,
      session: { code, playerId, sessionToken, nickname: player.nickname },
      snapshot: this.getSnapshot(room, playerId),
    };
  }

  canRejoin(rawCode: unknown, rawToken: unknown) {
    const code = typeof rawCode === 'string' ? rawCode.trim().toUpperCase() : '';
    const token = typeof rawToken === 'string' ? rawToken.trim() : '';
    if (!code || !token) {
      return { ok: false as const, error: 'Session expired or invalid.', code: 'INVALID_SESSION' };
    }
    const room = this.rooms.get(code);
    if (!room) {
      return { ok: false as const, error: 'Room no longer exists.', code: 'INVALID_CODE' };
    }
    const player = room.players.find((p) => !p.isBot && p.sessionToken === token);
    if (!player) {
      return { ok: false as const, error: 'Session expired or invalid.', code: 'INVALID_SESSION' };
    }
    return {
      ok: true as const,
      code: room.code,
      phase: room.phase,
      nickname: player.nickname,
    };
  }

  rejoinRoom(socketId: string, rawCode: unknown, rawToken: unknown) {
    const code = typeof rawCode === 'string' ? rawCode.trim().toUpperCase() : '';
    const token = typeof rawToken === 'string' ? rawToken.trim() : '';
    if (!code || !token) {
      return { ok: false as const, error: 'Session expired or invalid.', code: 'INVALID_SESSION' };
    }
    const room = this.rooms.get(code);
    if (!room) {
      return { ok: false as const, error: 'Room no longer exists.', code: 'INVALID_CODE' };
    }
    const player = room.players.find((p) => !p.isBot && p.sessionToken === token);
    if (!player) {
      return { ok: false as const, error: 'Session expired or invalid.', code: 'INVALID_SESSION' };
    }

    const oldSocketId = player.socketId;
    if (oldSocketId && oldSocketId !== socketId) {
      this.socketToSession.delete(oldSocketId);
      this.io.to(oldSocketId).emit('room:session-replaced', {
        reason: 'Your seat was taken over by another tab.',
      });
      this.io.sockets?.sockets?.get(oldSocketId)?.leave(code);
    }
    player.socketId = socketId;
    player.connected = true;
    player.disconnectedAt = null;
    this.socketToSession.set(socketId, { code, playerId: player.id });
    this.unpauseRoomIfNeeded(room, player.nickname);
    if (room.phase === 'bidding' && room.auction) {
      this.nextTurn(room, room.auction.currentTurnPlayerId, Date.now(), true);
    } else {
      this.broadcastState(room);
    }

    return {
      ok: true as const,
      session: { code, playerId: player.id, sessionToken: player.sessionToken, nickname: player.nickname },
      snapshot: this.getSnapshot(room, player.id),
    };
  }

  updateSettings(socketId: string, rawSettings: Partial<RoomSettings>) {
    const found = this.findPlayerBySocket(socketId);
    if (!found) return { ok: false as const, error: 'Not in a room.' };
    const { room, player } = found;
    if (!player.isHost) return { ok: false as const, error: 'Only the host can change settings.' };
    if (room.phase !== 'lobby') return { ok: false as const, error: 'Settings are locked after start.' };

    const res = sanitizeRoomSettings({ ...room.settings, ...rawSettings });
    if (!res.ok) return { ok: false as const, error: res.error };

    if (res.settings.maxPlayers < room.players.length) {
      return {
        ok: false as const,
        error: `Max players cannot be below current player count (${room.players.length}).`,
      };
    }

    room.settings = res.settings;
    room.poolSize = this.getHeroPool(room.settings.universes).length;
    const budget = calculateInitialBudget(room.settings.budgetPerPlayer);
    for (const p of room.players) {
      p.budget = budget;
      p.skipsLeft = room.settings.skipsPerPlayer;
    }
    this.broadcastState(room);
    return { ok: true as const, snapshot: this.getSnapshot(room, player.id) };
  }

  toggleReady(socketId: string) {
    const found = this.findPlayerBySocket(socketId);
    if (!found) return { ok: false as const, error: 'Not in a room.' };
    const { room, player } = found;
    if (room.phase !== 'lobby') return { ok: false as const, error: 'Game already started.' };
    player.isReady = !player.isReady;
    this.broadcastState(room);
    return { ok: true as const };
  }

  addBot(socketId: string) {
    const found = this.findPlayerBySocket(socketId);
    if (!found) return { ok: false as const, error: 'Not in a room.' };
    const { room, player } = found;
    if (!player.isHost) return { ok: false as const, error: 'Only the host can add bots.' };
    if (room.phase !== 'lobby') return { ok: false as const, error: 'Game already started.' };
    if (room.players.length >= room.settings.maxPlayers) {
      return { ok: false as const, error: 'Room is already full.' };
    }

    const usedNames = new Set(room.players.map((p) => p.nickname.toLowerCase()));
    let botName = BOT_NAMES.find((n) => !usedNames.has(n.toLowerCase()));
    if (!botName) {
      let idx = 1;
      while (usedNames.has(`bot ${idx}`)) idx++;
      botName = `Bot ${idx}`;
    }

    const bot: InternalPlayer = {
      id: `bot_${randomBytes(5).toString('hex')}`,
      nickname: botName,
      sessionToken: '',
      socketId: null,
      isHost: false,
      isBot: true,
      isReady: true,
      connected: true,
      disconnectedAt: null,
      budget: calculateInitialBudget(room.settings.budgetPerPlayer),
      skipsLeft: room.settings.skipsPerPlayer,
      squad: [],
      color: PLAYER_COLORS[room.players.length % PLAYER_COLORS.length],
      hasBidThisLot: false,
      skippedThisLot: false,
    };

    room.players.push(bot);
    this.pushFeed(room, `Bot ${bot.nickname} joined.`, 'system');
    this.broadcastState(room);
    return { ok: true as const };
  }

  removeBot(socketId: string, botId: string) {
    const found = this.findPlayerBySocket(socketId);
    if (!found) return { ok: false as const, error: 'Not in a room.' };
    const { room, player } = found;
    if (!player.isHost) return { ok: false as const, error: 'Only the host can remove bots.' };
    if (room.phase !== 'lobby') return { ok: false as const, error: 'Game already started.' };

    const idx = room.players.findIndex((p) => p.id === botId && p.isBot);
    if (idx === -1) return { ok: false as const, error: 'Bot not found.' };
    const [removed] = room.players.splice(idx, 1);
    this.pushFeed(room, `Bot ${removed.nickname} removed.`, 'system');
    this.broadcastState(room);
    return { ok: true as const };
  }

  startGame(socketId: string) {
    const found = this.findPlayerBySocket(socketId);
    if (!found) return { ok: false as const, error: 'Not in a room.' };
    const { room, player } = found;
    if (!player.isHost) return { ok: false as const, error: 'Only the host can start the game.' };
    if (room.phase !== 'lobby') return { ok: false as const, error: 'Game already started.' };
    if (room.players.length < 2) {
      return { ok: false as const, error: 'At least 2 players are required to start.' };
    }

    const requiredHeroes = room.players.length * room.settings.slotsPerPlayer;
    const rawPool = this.getHeroPool(room.settings.universes);
    if (rawPool.length < requiredHeroes) {
      const maxSlots = Math.floor(rawPool.length / room.players.length);
      return {
        ok: false as const,
        error: `Not enough heroes: need ${requiredHeroes} (${room.players.length} players × ${room.settings.slotsPerPlayer} slots), but selected collection only has ${rawPool.length}. Maximum slots possible: ${maxSlots}.`,
      };
    }

    room.utcDate = getUtcDateString();
    const firstOpenerIdx = room.players.length > 0 ? this.randomIndex(room.players.length) : 0;
    room.lastOpenerIndex =
      room.players.length > 0
        ? (firstOpenerIdx - 1 + room.players.length) % room.players.length
        : -1;
    room.poolSize = rawPool.length;
    const enriched = rawPool.map((h) =>
      enrichHeroWithDailyPower(
        h,
        room.utcDate,
        room.settings.budgetPerPlayer,
        room.settings.slotsPerPlayer
      )
    );
    room.deck = auctionDeck(enriched, room.shown);
    room.shown.clear();

    const initialBudget = calculateInitialBudget(room.settings.budgetPerPlayer);
    for (const p of room.players) {
      p.budget = initialBudget;
      p.skipsLeft = room.settings.skipsPerPlayer;
      p.squad = [];
      p.hasBidThisLot = false;
      p.skippedThisLot = false;
    }

    this.pushFeed(
      room,
      `Auction started! Daily Power date: ${room.utcDate}. Budget: $${initialBudget}.`,
      'system'
    );
    this.startNextLot(room);
    return { ok: true as const };
  }

  private startNextLot(room: InternalRoom) {
    this.clearRoomTimers(room);

    const everyoneFull = room.players.every(
      (p) => p.squad.length >= room.settings.slotsPerPlayer
    );
    const anyEligible = room.players.some((p) =>
      isPlayerEligible(p, room.settings.slotsPerPlayer)
    );

    if (everyoneFull || !anyEligible || room.deck.length === 0) {
      this.finishToBattle(room);
      return;
    }

    const openerPick = pickNextOpener(
      room.players,
      room.lastOpenerIndex,
      room.settings.slotsPerPlayer
    );
    if (!openerPick) {
      this.finishToBattle(room);
      return;
    }
    room.lastOpenerIndex = openerPick.openerIndex;

    const nextHero = room.deck.shift()!;
    room.shown.add(nextHero.id);
    const previewHero = room.deck[0] ?? null;

    for (const p of room.players) {
      p.hasBidThisLot = false;
      p.skippedThisLot = !p.isBot && !p.connected;
      p.autoSkippedThisLot = false;
    }

    const lotNumber = (room.auction?.lotNumber ?? 0) + 1;
    const now = Date.now();
    const introEndsAt = lotNumber === 1 ? now + FIRST_OPENER_INTRO_MS : null;
    const turnStart = introEndsAt ?? now;
    const turnDurationMs = room.settings.turnTimerEnabled
      ? room.settings.decisionTimeSeconds * 1000
      : 0;

    room.phase = 'bidding';
    room.auction = {
      lotNumber,
      currentHero: nextHero,
      nextImageUrl: previewHero ? getHeroImage(previewHero.id, previewHero.imageUrl).card : null,
      currentBid: 0,
      highBidderId: null,
      highBidderName: null,
      openerId: openerPick.opener.id,
      openerName: openerPick.opener.nickname,
      openerActed: false,
      currentTurnPlayerId: openerPick.opener.id,
      currentTurnPlayerName: openerPick.opener.nickname,
      nextTurnPlayerId: null,
      nextTurnPlayerName: null,
      turnStartedAt: turnStart,
      turnEndsAt: null,
      turnDurationMs,
      introEndsAt,
      lastResolution: null,
    };

    this.pushFeed(
      room,
      `Lot #${String(lotNumber).padStart(3, '0')}: ${nextHero.name} — ${openerPick.opener.nickname} to open!`,
      'info'
    );
    const prevIdx = (openerPick.openerIndex - 1 + room.players.length) % room.players.length;
    const afterId = room.players[prevIdx]?.id ?? null;
    this.nextTurn(room, afterId, turnStart);
  }

  /**
   * Single turn-advancement function called after every lot action:
   * bid, skip, no thanks, timeout, auto-skip, disconnect, rejoin, leave, and new lot.
   *
   * Invariant: when room.phase === 'bidding', exactly one eligible connected player
   * holds the turn; otherwise the lot resolves immediately as sold or unsold.
   */
  private nextTurn(
    room: InternalRoom,
    afterPlayerId: string | null,
    now = Date.now(),
    preserveCurrentIfValid = false
  ) {
    if (room.phase !== 'bidding' || !room.auction) return;

    this.markUnaffordable(room);

    if (shouldCloseLotEarly(room.players, room.auction.highBidderId, room.settings.slotsPerPlayer)) {
      this.resolveLot(room);
      return;
    }

    if (preserveCurrentIfValid && room.auction.currentTurnPlayerId) {
      const current = room.players.find((p) => p.id === room.auction!.currentTurnPlayerId);
      if (
        current &&
        isTurnEligible(current, room.auction.highBidderId, room.settings.slotsPerPlayer)
      ) {
        this.refreshTurnOrder(room);
        this.scheduleBotTurn(room);
        this.broadcastState(room);
        return;
      }
    }

    const nextPlayer = pickNextTurnPlayer(
      room.players,
      afterPlayerId,
      room.auction.highBidderId,
      room.settings.slotsPerPlayer
    );

    if (!nextPlayer) {
      this.resolveLot(room);
      return;
    }

    // If the original opener was auto-skipped (unaffordable), mark openerActed so others get free No thanks.
    if (room.auction.highBidderId === null) {
      const opener = room.players.find((p) => p.id === room.auction!.openerId);
      if (opener && opener.skippedThisLot) {
        room.auction.openerActed = true;
      }
    }

    this.setTurnOrder(room, nextPlayer, now);
    this.scheduleBotTurn(room);
    this.broadcastState(room);
  }

  private setTurnOrder(room: InternalRoom, target: RoomPlayer | null, now = Date.now()) {
    if (!room.auction) return;
    const { current, next } = computeTurnOrder(
      room.players,
      target?.id ?? null,
      room.auction.highBidderId,
      room.settings.slotsPerPlayer
    );
    room.auction.currentTurnPlayerId = current?.id ?? null;
    room.auction.currentTurnPlayerName = current?.nickname ?? null;
    room.auction.nextTurnPlayerId = next?.id ?? null;
    room.auction.nextTurnPlayerName = next?.nickname ?? null;
    room.auction.turnStartedAt = now;
    room.auction.turnDurationMs = room.settings.turnTimerEnabled
      ? room.settings.decisionTimeSeconds * 1000
      : 0;
    room.auction.turnEndsAt =
      current && room.settings.turnTimerEnabled ? now + room.auction.turnDurationMs : null;
    this.scheduleTurnTimer(room);
  }

  private scheduleTurnTimer(room: InternalRoom) {
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = null;
    }
    if (
      !room.settings.turnTimerEnabled ||
      room.phase !== 'bidding' ||
      !room.auction ||
      room.isPaused ||
      !room.auction.currentTurnPlayerId ||
      room.auction.turnEndsAt === null
    ) {
      return;
    }
    const delay = Math.max(0, room.auction.turnEndsAt - Date.now());
    room.turnTimer = setTimeout(() => {
      this.handleTurnTimeout(room);
    }, delay);
  }

  private executeTurnTimeoutAction(room: InternalRoom, turnPlayer: InternalPlayer) {
    if (!room.auction) return { ok: false as const, error: 'No active lot.' };
    const isOpeningTurn =
      !room.auction.openerActed &&
      room.auction.highBidderId === null &&
      turnPlayer.id === room.auction.openerId;

    if (isOpeningTurn && turnPlayer.skipsLeft <= 0 && turnPlayer.budget >= 1) {
      return this.applyBid(room, turnPlayer, 1, true);
    }

    return this.applySkip(room, turnPlayer, true);
  }

  private handleTurnTimeout(room: InternalRoom) {
    if (!room.settings.turnTimerEnabled || room.phase !== 'bidding' || !room.auction || room.isPaused) return;
    const turnPlayer = room.players.find((p) => p.id === room.auction!.currentTurnPlayerId);
    if (!turnPlayer) return;
    this.executeTurnTimeoutAction(room, turnPlayer);
  }

  hostPassTurn(socketId: string) {
    const found = this.findPlayerBySocket(socketId);
    if (!found) return { ok: false as const, error: 'Not in a room.' };
    const { room, player } = found;
    if (!player.isHost) {
      return { ok: false as const, error: 'Only the host can pass for an idle player.' };
    }
    if (room.settings.turnTimerEnabled) {
      return { ok: false as const, error: 'Turn timer is enabled.' };
    }
    if (room.phase !== 'bidding' || !room.auction) {
      return { ok: false as const, error: 'No active lot.' };
    }
    const turnPlayer = room.players.find((p) => p.id === room.auction!.currentTurnPlayerId);
    if (!turnPlayer || turnPlayer.isBot || !turnPlayer.connected) {
      return { ok: false as const, error: 'No connected player is currently on the clock.' };
    }
    if (Date.now() - room.auction.turnStartedAt < IDLE_PASS_AFTER_MS) {
      return { ok: false as const, error: 'Player has not been idle for 60 seconds yet.' };
    }
    return this.executeTurnTimeoutAction(room, turnPlayer);
  }

  private refreshTurnOrder(room: InternalRoom) {
    if (!room.auction) return;
    const { current, next } = computeTurnOrder(
      room.players,
      room.auction.currentTurnPlayerId,
      room.auction.highBidderId,
      room.settings.slotsPerPlayer
    );
    room.auction.currentTurnPlayerId = current?.id ?? null;
    room.auction.currentTurnPlayerName = current?.nickname ?? null;
    room.auction.nextTurnPlayerId = next?.id ?? null;
    room.auction.nextTurnPlayerName = next?.nickname ?? null;
  }

  private scheduleBotTurn(room: InternalRoom) {
    if (room.botTimer) clearTimeout(room.botTimer);
    if (room.phase !== 'bidding' || !room.auction || room.isPaused) return;

    const turnPlayer = room.players.find((p) => p.id === room.auction!.currentTurnPlayerId);
    if (!turnPlayer || !turnPlayer.isBot) return;

    const introDelay = room.auction.introEndsAt ? Math.max(0, room.auction.introEndsAt - Date.now()) : 0;
    const delay = introDelay + 550 + Math.floor(Math.random() * 650);
    room.botTimer = setTimeout(() => {
      if (room.phase !== 'bidding' || !room.auction || room.isPaused) return;
      if (room.auction.currentTurnPlayerId !== turnPlayer.id) return;
      const decision = decideBotAction({
        bot: turnPlayer,
        hero: room.auction.currentHero,
        currentBid: room.auction.currentBid,
        highBidderId: room.auction.highBidderId,
        slotsPerPlayer: room.settings.slotsPerPlayer,
        budgetPerPlayer: room.settings.budgetPerPlayer,
        isOpener: turnPlayer.id === room.auction.openerId,
        openerActed: room.auction.openerActed,
      });

      if (decision.action === 'bid') {
        this.applyBid(room, turnPlayer, decision.amount);
      } else if (decision.action === 'skip') {
        this.applySkip(room, turnPlayer);
      }
    }, delay);
  }

  placeBid(socketId: string, rawAmount: unknown) {
    const found = this.findPlayerBySocket(socketId);
    if (!found) return { ok: false as const, error: 'Not in a room.' };
    const { room, player } = found;
    if (room.phase !== 'bidding' || !room.auction) {
      return { ok: false as const, error: 'No active lot to bid on.' };
    }
    const amount = Number(rawAmount);
    return this.applyBid(room, player, amount);
  }

  private canStillBid(player: InternalPlayer, price: number, slotsPerPlayer: number): boolean {
    return canStillBid(player, price, slotsPerPlayer);
  }

  private markUnaffordable(room: InternalRoom) {
    const auction = room.auction;
    if (!auction) return;
    const slots = room.settings.slotsPerPlayer;
    for (const p of room.players) {
      if (p.id === auction.highBidderId || p.skippedThisLot || !isPlayerEligible(p, slots)) continue;
      if (!this.canStillBid(p, auction.currentBid, slots)) {
        // Use the existing out flag for validation, bot scheduling and early sales.
        // Do not invoke applySkip, which can spend an opener's token.
        p.skippedThisLot = true;
        p.autoSkippedThisLot = true;
      }
    }
  }

  private applyBid(room: InternalRoom, player: InternalPlayer, amount: number, allowAtDeadline = false) {
    if (room.phase !== 'bidding' || !room.auction) {
      return { ok: false as const, error: 'Lot already closed.' };
    }
    const now = Date.now();
    if (!allowAtDeadline && room.auction.turnEndsAt !== null && now >= room.auction.turnEndsAt) {
      return { ok: false as const, error: 'Turn time is up.' };
    }
    const opener = room.players.find((p) => p.id === room.auction!.openerId);
    const effectiveOpenerActed =
      room.auction.openerActed || (opener ? !opener.isBot && !opener.connected : true);
    const check = validateBid({
      player,
      amount,
      currentBid: room.auction.currentBid,
      highBidderId: room.auction.highBidderId,
      slotsPerPlayer: room.settings.slotsPerPlayer,
      openerId: room.auction.openerId,
      openerActed: effectiveOpenerActed,
      currentTurnPlayerId: room.auction.currentTurnPlayerId,
    });
    if (!check.ok) return check;

    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = null;
    }

    room.auction.currentBid = amount;
    room.auction.highBidderId = player.id;
    room.auction.highBidderName = player.nickname;
    player.hasBidThisLot = true;
    room.auction.openerActed = true;
    room.auction.introEndsAt = null;

    this.pushFeed(room, `${player.nickname} bids $${amount}!`, 'bid');
    this.nextTurn(room, player.id, now);
    return { ok: true as const };
  }

  skipLot(socketId: string) {
    const found = this.findPlayerBySocket(socketId);
    if (!found) return { ok: false as const, error: 'Not in a room.' };
    const { room, player } = found;
    if (room.phase !== 'bidding' || !room.auction) {
      return { ok: false as const, error: 'No active lot to skip.' };
    }
    return this.applySkip(room, player);
  }

  private applySkip(room: InternalRoom, player: InternalPlayer, allowAtDeadline = false) {
    if (room.phase !== 'bidding' || !room.auction) {
      return { ok: false as const, error: 'Lot already closed.' };
    }
    const now = Date.now();
    if (!allowAtDeadline && room.auction.turnEndsAt !== null && now >= room.auction.turnEndsAt) {
      return { ok: false as const, error: 'Turn time is up.' };
    }
    const opener = room.players.find((p) => p.id === room.auction!.openerId);
    const effectiveOpenerActed =
      room.auction.openerActed || (opener ? !opener.isBot && !opener.connected : true);
    const check = validateSkipOrOut({
      player,
      highBidderId: room.auction.highBidderId,
      slotsPerPlayer: room.settings.slotsPerPlayer,
      openerId: room.auction.openerId,
      openerActed: effectiveOpenerActed,
      currentTurnPlayerId: room.auction.currentTurnPlayerId,
    });
    if (!check.ok) return check;

    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = null;
    }

    player.skippedThisLot = true;
    room.auction.introEndsAt = null;
    if (check.spendsSkip) {
      player.skipsLeft = Math.max(0, player.skipsLeft - 1);
    }
    if (!room.auction.openerActed && player.id === room.auction.openerId) {
      room.auction.openerActed = true;
    }
    this.pushFeed(room, `${player.nickname} is out.`, 'info');
    this.nextTurn(room, player.id, now);
    return { ok: true as const };
  }

  private resolveLot(room: InternalRoom) {
    if (room.phase !== 'bidding' || !room.auction) return;
    this.clearRoomTimers(room);

    const auction = room.auction;
    const hero = auction.currentHero;
    auction.currentTurnPlayerId = null;
    auction.currentTurnPlayerName = null;
    auction.nextTurnPlayerId = null;
    auction.nextTurnPlayerName = null;
    auction.turnEndsAt = null;

    let resolution: LotResolution;

    if (auction.highBidderId && auction.currentBid > 0) {
      const winner = room.players.find((p) => p.id === auction.highBidderId)!;
      winner.budget -= auction.currentBid;
      winner.squad.push({ hero, price: auction.currentBid });
      resolution = {
        kind: 'sold',
        hero,
        winnerId: winner.id,
        winnerName: winner.nickname,
        price: auction.currentBid,
        lotNumber: auction.lotNumber,
      };
      this.pushFeed(
        room,
        `SOLD! ${hero.name} to ${winner.nickname} for $${auction.currentBid}!`,
        'sold'
      );
      this.io.to(room.code).emit('auction:sold', resolution);
    } else {
      resolution = {
        kind: 'unsold',
        hero,
        winnerId: null,
        winnerName: null,
        price: 0,
        lotNumber: auction.lotNumber,
      };
      this.pushFeed(room, `UNSOLD! ${hero.name} passed.`, 'unsold');
      this.io.to(room.code).emit('auction:unsold', resolution);
    }

    room.phase = 'lot-resolved';
    room.auction.lastResolution = resolution;
    this.broadcastState(room);

    room.resolveTimer = setTimeout(() => {
      this.startNextLot(room);
    }, LOT_RESOLVE_PAUSE_MS);
  }

  private finishToBattle(room: InternalRoom) {
    this.clearRoomTimers(room);
    room.phase = 'battle';
    room.auction = null;
    const battleId = `${room.code}-${Date.now()}`;
    const results = runRoundRobinBattle(
      room.players,
      room.utcDate,
      Math.random,
      battleId,
      room.settings.luckEnabled
    );
    room.battleResults = results;
    const champ = results.standings[0];
    if (champ) {
      this.pushFeed(room, `${champ.nickname} wins the championship!`, 'system');
    }
    this.io.to(room.code).emit('game:battle-results', results);
    this.broadcastState(room);
  }

  rematchRoom(socketId: string) {
    const found = this.findPlayerBySocket(socketId);
    if (!found) return { ok: false as const, error: 'Not in a room.' };
    const { room, player } = found;
    if (room.phase !== 'battle' && room.phase !== 'finished') {
      return { ok: false as const, error: 'Rematch is only available after a game ends.' };
    }
    if (!player.isHost) {
      return { ok: false as const, error: 'Only the host can trigger a rematch.' };
    }

    this.clearRoomTimers(room);
    room.lastOpenerIndex = -1;
    const budget = calculateInitialBudget(room.settings.budgetPerPlayer);
    room.phase = 'lobby';
    room.auction = null;
    room.battleResults = null;
    room.deck = [];
    for (const p of room.players) {
      p.budget = budget;
      p.skipsLeft = room.settings.skipsPerPlayer;
      p.squad = [];
      p.hasBidThisLot = false;
      p.skippedThisLot = false;
      p.isReady = p.isHost || p.isBot;
    }
    this.pushFeed(room, `${player.nickname} started a rematch lobby!`, 'system');
    this.broadcastState(room);
    return { ok: true as const };
  }

  endRoom(socketId: string) {
    const found = this.findPlayerBySocket(socketId);
    if (!found) return { ok: false as const, error: 'Not in a room.' };
    const { room, player } = found;
    if (!player.isHost) {
      return { ok: false as const, error: 'Only the host can end the game.' };
    }

    this.clearRoomTimers(room);
    this.clearPauseTimer(room);
    this.io.to(room.code).emit('room:ended', {
      code: room.code,
      by: player.nickname,
    });
    for (const p of room.players) {
      if (p.socketId) {
        this.socketToSession.delete(p.socketId);
      }
    }
    this.rooms.delete(room.code);
    return { ok: true as const };
  }

  leaveRoom(socketId: string) {
    const found = this.findPlayerBySocket(socketId);
    if (!found) return;
    const { room, player } = found;
    this.socketToSession.delete(socketId);

    const wasCurrentTurn = room.auction?.currentTurnPlayerId === player.id;
    const idx = room.players.findIndex((p) => p.id === player.id);
    if (idx !== -1) {
      room.players.splice(idx, 1);
    }
    this.pushFeed(room, `${player.nickname} left the room.`, 'system');
    this.reassignHostIfNeeded(room);

    if (!room.players.some((p) => !p.isBot)) {
      this.clearRoomTimers(room);
      this.clearPauseTimer(room);
      this.rooms.delete(room.code);
      return;
    }

    if (room.phase === 'bidding' && room.auction) {
      const prevIdx = idx > 0 ? idx - 1 : room.players.length - 1;
      const prevPlayer = room.players[prevIdx] ?? null;
      this.nextTurn(room, prevPlayer?.id ?? null, Date.now(), !wasCurrentTurn);
      return;
    }
    this.broadcastState(room);
  }

  private pauseRoom(room: InternalRoom) {
    this.clearRoomTimers(room);
    this.clearPauseTimer(room);
    room.isPaused = true;
    room.allHumansLeftAt = Date.now();
    if (room.phase === 'bidding' && room.auction && room.auction.turnEndsAt != null) {
      room.pausedTurnRemainingMs = Math.max(0, room.auction.turnEndsAt - Date.now());
    }
    room.pauseDeleteTimer = setTimeout(() => {
      if (!this.rooms.has(room.code)) return;
      const anyHumanConnected = room.players.some((p) => !p.isBot && p.connected);
      if (anyHumanConnected) return;
      this.clearRoomTimers(room);
      this.clearPauseTimer(room);
      this.io.to(room.code).emit('room:closed', {
        reason: 'Room closed after all players left for 10 minutes.',
      });
      this.rooms.delete(room.code);
    }, ALL_HUMANS_AWAY_TTL_MS);
    room.pauseDeleteTimer.unref?.();
  }

  private unpauseRoomIfNeeded(room: InternalRoom, nickname: string) {
    this.clearPauseTimer(room);
    room.allHumansLeftAt = null;
    if (!room.isPaused) {
      this.pushFeed(room, `${nickname} reconnected.`, 'system');
      return;
    }
    room.isPaused = false;
    this.pushFeed(room, `${nickname} reconnected. Game resumed.`, 'system');
    if (room.phase === 'bidding' && room.auction) {
      if (room.pausedTurnRemainingMs != null) {
        room.auction.turnEndsAt = Date.now() + room.pausedTurnRemainingMs;
        room.pausedTurnRemainingMs = null;
      }
      this.scheduleTurnTimer(room);
      this.scheduleBotTurn(room);
    } else if (room.phase === 'lot-resolved') {
      room.resolveTimer = setTimeout(() => {
        this.startNextLot(room);
      }, LOT_RESOLVE_PAUSE_MS);
    }
  }

  handleDisconnect(socketId: string) {
    const found = this.findPlayerBySocket(socketId);
    if (!found) return;
    const { room, player } = found;
    this.socketToSession.delete(socketId);
    player.connected = false;
    player.disconnectedAt = Date.now();
    player.socketId = null;
    const wasCurrentTurn = room.auction?.currentTurnPlayerId === player.id;
    if (room.phase === 'bidding' && room.auction) {
      player.skippedThisLot = true;
    room.auction.introEndsAt = null;
    }
    this.pushFeed(room, `${player.nickname} is away.`, 'system');
    this.reassignHostIfNeeded(room);

    const anyHumanConnected = room.players.some((p) => !p.isBot && p.connected);
    if (!anyHumanConnected) {
      this.pauseRoom(room);
      this.broadcastState(room);
      return;
    }

    if (room.phase === 'bidding' && room.auction) {
      this.nextTurn(room, player.id, Date.now(), !wasCurrentTurn);
      return;
    }
    this.broadcastState(room);
  }

  private reassignHostIfNeeded(room: InternalRoom) {
    const currentHost = room.players.find((p) => p.isHost);
    if (currentHost && currentHost.connected) return;
    const nextHuman = room.players.find((p) => !p.isBot && p.connected);
    if (nextHuman) {
      if (currentHost) currentHost.isHost = false;
      nextHuman.isHost = true;
      this.pushFeed(room, `${nextHuman.nickname} is now the host.`, 'system');
    }
  }

  private cleanupIdleRooms() {
    const now = Date.now();
    for (const [code, room] of this.rooms.entries()) {
      const noHumansConnected = !room.players.some((p) => !p.isBot && p.connected);
      const awayExpired =
        noHumansConnected &&
        room.allHumansLeftAt !== null &&
        now - room.allHumansLeftAt >= ALL_HUMANS_AWAY_TTL_MS;

      if (awayExpired || now - room.lastActivityAt > IDLE_ROOM_TTL_MS) {
        this.clearRoomTimers(room);
        this.clearPauseTimer(room);
        this.io.to(code).emit('room:closed', { reason: 'Room closed due to inactivity.' });
        this.rooms.delete(code);
      }
    }
  }
}
