import type {
  BattleHighlight,
  BattleHighlights,
  BattleMatch,
  BattleResults,
  BattleStanding,
  Hero,
  HeroStats,
  HeroWithDailyPower,
  RoomPlayer,
  RoomSettings,
  StatComparisonRow,
  StatKey,
  SquadSlot,
  Universe,
} from './types';
import { ALL_UNIVERSES } from './types';

export const RECONNECT_GRACE_MS = 60_000;
export const IDLE_PASS_AFTER_MS = 60_000;
export const ALL_HUMANS_AWAY_TTL_MS = 10 * 60_000;
export const IDLE_ROOM_TTL_MS = 30 * 60_000;
export const MIN_DECISION_TIME_SECONDS = 20;
export const MAX_DECISION_TIME_SECONDS = 60;
export const DECISION_TIME_STEP = 5;
export const DEFAULT_DECISION_TIME_SECONDS = 30;
export const MIN_BUDGET_PER_PLAYER = 50;
export const MAX_BUDGET_PER_PLAYER = 1000;
export const BUDGET_STEP = 50;
export const DEFAULT_BUDGET_PER_PLAYER = 100;

export const STAT_ORDER: Array<{ key: StatKey; label: string }> = [
  { key: 'intelligence', label: 'INT' },
  { key: 'strength', label: 'STR' },
  { key: 'speed', label: 'SPD' },
  { key: 'durability', label: 'DUR' },
  { key: 'power', label: 'PWR' },
  { key: 'combat', label: 'CMB' },
];

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function getUtcDateString(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Deterministic 32-bit FNV-1a hash used for daily power modifiers.
 */
export function fnv1aHash(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function getBasePower(hero: Hero): number {
  const s = hero.stats;
  return s.intelligence + s.strength + s.speed + s.durability + s.power + s.combat;
}

/**
 * Daily modifier in [-5, +5], deterministic per (heroId, utcDate).
 */
export function getDailyModifier(heroId: string, utcDate: string): number {
  const h = fnv1aHash(`${heroId}:${utcDate}`);
  return (h % 11) - 5;
}

export function getAdjustedStats(stats: HeroStats, dailyModifier: number): HeroStats {
  return {
    intelligence: clamp(stats.intelligence + dailyModifier, 0, 100),
    strength: clamp(stats.strength + dailyModifier, 0, 100),
    speed: clamp(stats.speed + dailyModifier, 0, 100),
    durability: clamp(stats.durability + dailyModifier, 0, 100),
    power: clamp(stats.power + dailyModifier, 0, 100),
    combat: clamp(stats.combat + dailyModifier, 0, 100),
  };
}

export function getDailyPower(hero: Hero, utcDate: string): {
  basePower: number;
  dailyModifier: number;
  dailyPower: number;
} {
  const basePower = getBasePower(hero);
  const dailyModifier = getDailyModifier(hero.id, utcDate);
  const adj = getAdjustedStats(hero.stats, dailyModifier);
  const dailyPower =
    adj.intelligence + adj.strength + adj.speed + adj.durability + adj.power + adj.combat;
  return { basePower, dailyModifier, dailyPower };
}

export function getSuggestedPriceFromPower(
  power: number,
  budgetPerPlayer: number = DEFAULT_BUDGET_PER_PLAYER,
  slotsPerPlayer: number = 5
): number {
  const avgSlotBudget = budgetPerPlayer / Math.max(1, slotsPerPlayer);
  let mult = 0.35;
  if (power >= 528) mult = 1.7;
  else if (power >= 468) mult = 1.35;
  else if (power >= 408) mult = 1.05;
  else if (power >= 348) mult = 0.8;
  else if (power >= 288) mult = 0.55;
  const maxPossible = Math.max(1, budgetPerPlayer - Math.max(0, slotsPerPlayer - 1));
  return clamp(Math.round(avgSlotBudget * mult), 1, maxPossible);
}

export function getBidQuickSteps(budgetPerPlayer: number): {
  pct1: number;
  pct5: number;
  pct10: number;
} {
  return {
    pct1: Math.max(1, Math.round(budgetPerPlayer * 0.01)),
    pct5: Math.max(1, Math.round(budgetPerPlayer * 0.05)),
    pct10: Math.max(1, Math.round(budgetPerPlayer * 0.1)),
  };
}

export function enrichHeroWithDailyPower(
  hero: Hero,
  utcDate: string,
  budgetPerPlayer: number = DEFAULT_BUDGET_PER_PLAYER,
  slotsPerPlayer: number = 5
): HeroWithDailyPower {
  const { basePower, dailyModifier, dailyPower } = getDailyPower(hero, utcDate);
  return {
    ...hero,
    basePower,
    dailyModifier,
    dailyPower,
    suggestedPrice: getSuggestedPriceFromPower(dailyPower, budgetPerPlayer, slotsPerPlayer),
  };
}

export function calculateInitialBudget(budgetPerPlayer: number = DEFAULT_BUDGET_PER_PLAYER): number {
  return clamp(Math.round(budgetPerPlayer), MIN_BUDGET_PER_PLAYER, MAX_BUDGET_PER_PLAYER);
}

export function getEmptySlots(player: { squad: readonly unknown[] }, slotsPerPlayer: number): number {
  return Math.max(0, slotsPerPlayer - player.squad.length);
}

/**
 * Max bid ensures the player can still spend at least $1 on every remaining empty slot.
 * maxBid = budget - (emptySlots - 1)
 */
export function calculateMaxBid(
  player: { budget: number; squad: readonly unknown[] },
  slotsPerPlayer: number
): number {
  const empty = getEmptySlots(player, slotsPerPlayer);
  if (empty <= 0) return 0;
  return Math.max(0, player.budget - (empty - 1));
}

export function isPlayerEligible(
  player: Pick<RoomPlayer, 'squad' | 'budget'>,
  slotsPerPlayer: number
): boolean {
  return getEmptySlots(player, slotsPerPlayer) > 0 && player.budget > 0;
}

/**
 * Whether a player can still place a higher bid at the given current price.
 * Requires an empty slot, not already out for the lot, and maxBid > price
 * (or maxBid >= 1 when no bids have been placed yet).
 */
export function canStillBid(
  player: Pick<RoomPlayer, 'squad' | 'budget' | 'skippedThisLot'>,
  price: number,
  slotsPerPlayer: number
): boolean {
  if (!isPlayerEligible(player, slotsPerPlayer) || player.skippedThisLot) return false;
  const maxBid = calculateMaxBid(player, slotsPerPlayer);
  return price > 0 ? maxBid > price : maxBid >= 1;
}

/**
 * Rotate opener through players who still have empty slots & budget.
 * Prefers connected humans or bots; falls back to any eligible player if all are disconnected.
 */
export function pickNextOpener(
  players: RoomPlayer[],
  lastOpenerIndex: number,
  slotsPerPlayer: number
): { opener: RoomPlayer; openerIndex: number } | null {
  if (players.length === 0) return null;
  for (let pass = 0; pass < 2; pass++) {
    const requireConnected = pass === 0;
    for (let step = 1; step <= players.length; step++) {
      const idx = ((lastOpenerIndex < -1 ? -1 : lastOpenerIndex) + step) % players.length;
      const candidate = players[idx];
      if (!isPlayerEligible(candidate, slotsPerPlayer)) continue;
      if (requireConnected && !candidate.isBot && !candidate.connected) continue;
      return { opener: candidate, openerIndex: idx };
    }
  }
  return null;
}

export function isTurnEligible(
  player: Pick<RoomPlayer, 'id' | 'squad' | 'budget' | 'skippedThisLot' | 'isBot' | 'connected'>,
  highBidderId: string | null,
  slotsPerPlayer: number
): boolean {
  if (!isPlayerEligible(player, slotsPerPlayer)) return false;
  if (player.skippedThisLot) return false;
  if (highBidderId && player.id === highBidderId) return false;
  if (!player.isBot && !player.connected) return false;
  return true;
}

/**
 * Find the next eligible seat in fixed round-robin order after `afterPlayerId`.
 */
export function pickNextTurnPlayer(
  players: RoomPlayer[],
  afterPlayerId: string | null,
  highBidderId: string | null,
  slotsPerPlayer: number
): RoomPlayer | null {
  if (players.length === 0) return null;
  const startIdx = afterPlayerId ? players.findIndex((p) => p.id === afterPlayerId) : -1;
  for (let step = 1; step <= players.length; step++) {
    const idx = ((startIdx < 0 ? -1 : startIdx) + step) % players.length;
    const candidate = players[idx];
    if (isTurnEligible(candidate, highBidderId, slotsPerPlayer)) {
      return candidate;
    }
  }
  return null;
}

export function computeTurnOrder(
  players: RoomPlayer[],
  currentTurnPlayerId: string | null,
  highBidderId: string | null,
  slotsPerPlayer: number
): { current: RoomPlayer | null; next: RoomPlayer | null } {
  const current = currentTurnPlayerId
    ? players.find((p) => p.id === currentTurnPlayerId && isTurnEligible(p, highBidderId, slotsPerPlayer)) ?? null
    : null;
  if (!current) return { current: null, next: null };
  const candidateNext = pickNextTurnPlayer(players, current.id, highBidderId, slotsPerPlayer);
  const next = candidateNext && candidateNext.id !== current.id ? candidateNext : null;
  return { current, next };
}

export function validateBid(params: {
  player: RoomPlayer;
  amount: number;
  currentBid: number;
  highBidderId: string | null;
  slotsPerPlayer: number;
  openerId?: string;
  openerActed?: boolean;
  currentTurnPlayerId?: string | null;
}): { ok: true } | { ok: false; error: string } {
  const { player, amount, currentBid, highBidderId, slotsPerPlayer, openerId, openerActed, currentTurnPlayerId } = params;
  if (currentTurnPlayerId !== undefined && player.id !== currentTurnPlayerId) {
    return { ok: false, error: 'Wait for your turn.' };
  }
  if (openerActed === false && openerId && player.id !== openerId) {
    return { ok: false, error: 'Wait for the opener to act first.' };
  }
  if (!Number.isInteger(amount) || amount <= 0) {
    return { ok: false, error: 'Bid must be a positive whole dollar amount.' };
  }
  if (getEmptySlots(player, slotsPerPlayer) <= 0) {
    return { ok: false, error: 'Your squad is already full.' };
  }
  if (player.skippedThisLot) {
    return { ok: false, error: 'You are out for this lot.' };
  }
  if (highBidderId === player.id) {
    return { ok: false, error: 'You are already the highest bidder.' };
  }
  if (amount <= currentBid) {
    return { ok: false, error: `Bid must be higher than $${currentBid}.` };
  }
  const maxBid = calculateMaxBid(player, slotsPerPlayer);
  if (amount > maxBid) {
    return {
      ok: false,
      error: `Max bid is $${maxBid} so you can still fill remaining slots.`,
    };
  }
  return { ok: true };
}

export function shouldCloseLotEarly(
  players: RoomPlayer[],
  highBidderId: string | null,
  slotsPerPlayer: number
): boolean {
  const active = players.filter(
    (p) => isPlayerEligible(p, slotsPerPlayer) && (p.isBot || p.connected)
  );
  if (active.length === 0) return true;

  if (highBidderId) {
    const othersActive = active.some((p) => p.id !== highBidderId && !p.skippedThisLot);
    return !othersActive;
  }
  // No bids: close early once every active eligible player has skipped
  return active.every((p) => p.skippedThisLot);
}

/**
 * Validate whether a player can skip / say "No thanks" on the current lot.
 * Only the opener (before acting) spends a skip, and cannot skip with 0 skips left.
 * Everyone else (and the opener after being outbid) says "No thanks" for free.
 */
export function validateSkipOrOut(params: {
  player: RoomPlayer;
  highBidderId: string | null;
  slotsPerPlayer: number;
  openerId: string;
  openerActed: boolean;
  currentTurnPlayerId?: string | null;
}): { ok: true; spendsSkip: boolean } | { ok: false; error: string } {
  const { player, highBidderId, slotsPerPlayer, openerId, openerActed, currentTurnPlayerId } = params;
  if (currentTurnPlayerId !== undefined && player.id !== currentTurnPlayerId) {
    return { ok: false, error: 'Wait for your turn.' };
  }
  if (!isPlayerEligible(player, slotsPerPlayer)) {
    return { ok: false, error: 'You are watching this lot.' };
  }
  if (player.skippedThisLot) {
    return { ok: false, error: 'You are already out for this lot.' };
  }
  if (highBidderId === player.id) {
    return { ok: false, error: 'You cannot leave while you are the high bidder.' };
  }
  if (!openerActed && highBidderId === null) {
    if (player.id !== openerId) {
      return { ok: false, error: 'Wait for the opener to act first.' };
    }
    if ((player.skipsLeft ?? 0) <= 0) {
      return { ok: false, error: 'You have 0 skips left — you must bid at least $1.' };
    }
    return { ok: true, spendsSkip: true };
  }
  return { ok: true, spendsSkip: false };
}

export function coinRewardForRank(rankZeroBased: number): number {
  if (rankZeroBased === 0) return 150;
  if (rankZeroBased === 1) return 90;
  if (rankZeroBased === 2) return 50;
  return 20;
}

export function sanitizeRoomSettings(input: Partial<RoomSettings>): {
  ok: true;
  settings: RoomSettings;
} | { ok: false; error: string } {
  const maxPlayers = Math.round(Number(input.maxPlayers));
  const slotsPerPlayer = Math.round(Number(input.slotsPerPlayer));
  const skipsPerPlayer = Math.round(Number(input.skipsPerPlayer));
  const turnTimerEnabled =
    input.turnTimerEnabled === undefined ? true : Boolean(input.turnTimerEnabled);
  const rawDecisionTime = input.decisionTimeSeconds ?? DEFAULT_DECISION_TIME_SECONDS;
  const decisionTimeSeconds = Math.round(Number(rawDecisionTime));
  const rawBudget = input.budgetPerPlayer ?? DEFAULT_BUDGET_PER_PLAYER;
  const budgetPerPlayer = Math.round(Number(rawBudget));
  const luckEnabled = Boolean(input.luckEnabled);

  if (!Number.isFinite(maxPlayers) || maxPlayers < 2 || maxPlayers > 10) {
    return { ok: false, error: 'Players must be between 2 and 10.' };
  }
  if (!Number.isFinite(slotsPerPlayer) || slotsPerPlayer < 2 || slotsPerPlayer > 10) {
    return { ok: false, error: 'Slots per player must be between 2 and 10.' };
  }
  if (!Number.isFinite(skipsPerPlayer) || skipsPerPlayer < 1 || skipsPerPlayer > 10) {
    return { ok: false, error: 'Skips per player must be between 1 and 10.' };
  }
  if (
    !Number.isFinite(decisionTimeSeconds) ||
    decisionTimeSeconds < MIN_DECISION_TIME_SECONDS ||
    decisionTimeSeconds > MAX_DECISION_TIME_SECONDS ||
    decisionTimeSeconds % DECISION_TIME_STEP !== 0
  ) {
    return {
      ok: false,
      error: `Decision time must be between ${MIN_DECISION_TIME_SECONDS} and ${MAX_DECISION_TIME_SECONDS} seconds in ${DECISION_TIME_STEP}s steps.`,
    };
  }
  if (
    !Number.isFinite(budgetPerPlayer) ||
    budgetPerPlayer < MIN_BUDGET_PER_PLAYER ||
    budgetPerPlayer > MAX_BUDGET_PER_PLAYER ||
    budgetPerPlayer % BUDGET_STEP !== 0
  ) {
    return {
      ok: false,
      error: `Budget must be between $${MIN_BUDGET_PER_PLAYER} and $${MAX_BUDGET_PER_PLAYER} in $${BUDGET_STEP} steps.`,
    };
  }

  const rawUniverses = Array.isArray(input.universes) ? input.universes : [];
  const validSet = new Set<Universe>(ALL_UNIVERSES);
  const uniqueUniverses = Array.from(
    new Set(rawUniverses.filter((u): u is Universe => validSet.has(u as Universe)))
  );
  if (uniqueUniverses.length === 0) {
    return { ok: false, error: 'Select at least one universe.' };
  }

  const collectionMode =
    input.collectionMode && (input.collectionMode === 'mixed' || validSet.has(input.collectionMode))
      ? input.collectionMode
      : uniqueUniverses.length === 1
      ? uniqueUniverses[0]
      : 'mixed';

  return {
    ok: true,
    settings: {
      maxPlayers,
      slotsPerPlayer,
      skipsPerPlayer,
      turnTimerEnabled,
      decisionTimeSeconds,
      budgetPerPlayer,
      luckEnabled,
      collectionMode,
      universes: uniqueUniverses,
    },
  };
}

export function sanitizeNickname(raw: unknown): { ok: true; nickname: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') return { ok: false, error: 'Nickname is required.' };
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (cleaned.length < 1 || cleaned.length > 18) {
    return { ok: false, error: 'Nickname must be 1 to 18 characters.' };
  }
  return { ok: true, nickname: cleaned };
}

export function computeBattleHighlights(players: RoomPlayer[]): BattleHighlights {
  let mvp: BattleHighlight | null = null;
  let bestBargain: BattleHighlight | null = null;
  let biggestSpend: BattleHighlight | null = null;
  let bestBargainRatio = -1;

  for (const p of players) {
    for (const slot of p.squad) {
      if (!mvp || slot.hero.dailyPower > mvp.hero.dailyPower) {
        mvp = {
          hero: slot.hero,
          ownerName: p.nickname,
          price: slot.price,
          metricLabel: `${slot.hero.dailyPower} PWR`,
        };
      }
      const safePrice = Math.max(1, slot.price);
      const ratio = slot.hero.dailyPower / safePrice;
      if (!bestBargain || ratio > bestBargainRatio) {
        bestBargainRatio = ratio;
        bestBargain = {
          hero: slot.hero,
          ownerName: p.nickname,
          price: slot.price,
          metricLabel: `${ratio.toFixed(1)} PWR/$`,
        };
      }
      if (!biggestSpend || slot.price > biggestSpend.price) {
        biggestSpend = {
          hero: slot.hero,
          ownerName: p.nickname,
          price: slot.price,
          metricLabel: `$${slot.price}`,
        };
      }
    }
  }

  return { mvp, bestBargain, biggestSpend };
}

/**
 * Apply today's daily power modifier (-5..+5) equally to all 6 hero stats, clamped to [0, 100].
 */
export function getAdjustedHeroStats(hero: HeroWithDailyPower): HeroStats {
  return getAdjustedStats(hero.stats, hero.dailyModifier);
}

export function computeSquadStatTotals(squad: SquadSlot[]): HeroStats {
  const totals: HeroStats = {
    intelligence: 0,
    strength: 0,
    speed: 0,
    durability: 0,
    power: 0,
    combat: 0,
  };
  for (const slot of squad) {
    const adj = getAdjustedHeroStats(slot.hero);
    totals.intelligence += adj.intelligence;
    totals.strength += adj.strength;
    totals.speed += adj.speed;
    totals.durability += adj.durability;
    totals.power += adj.power;
    totals.combat += adj.combat;
  }
  return totals;
}

export function runRoundRobinBattle(
  players: RoomPlayer[],
  utcDate: string,
  rng: () => number = Math.random,
  battleId: string = `battle-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  luckEnabled: boolean = false
): BattleResults {
  const matches: BattleMatch[] = [];
  const wins = new Map<string, number>();
  const draws = new Map<string, number>();
  const losses = new Map<string, number>();
  players.forEach((p) => {
    wins.set(p.id, 0);
    draws.set(p.id, 0);
    losses.set(p.id, 0);
  });

  const statTotalsByPlayer = new Map<string, HeroStats>();
  for (const p of players) {
    statTotalsByPlayer.set(p.id, computeSquadStatTotals(p.squad));
  }

  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const pa = players[i];
      const pb = players[j];
      const totalsA = statTotalsByPlayer.get(pa.id)!;
      const totalsB = statTotalsByPlayer.get(pb.id)!;

      const statRows: StatComparisonRow[] = [];
      let pointsA = 0;
      let pointsB = 0;
      let totalStatSumA = 0;
      let totalStatSumB = 0;

      for (const { key, label } of STAT_ORDER) {
        const baseA = totalsA[key];
        const baseB = totalsB[key];
        const luckDeltaA = luckEnabled ? Math.round(baseA * (rng() * 0.2 - 0.1)) : 0;
        const luckDeltaB = luckEnabled ? Math.round(baseB * (rng() * 0.2 - 0.1)) : 0;
        const finalA = Math.max(0, baseA + luckDeltaA);
        const finalB = Math.max(0, baseB + luckDeltaB);
        const winner: 'A' | 'B' | 'draw' =
          finalA > finalB ? 'A' : finalB > finalA ? 'B' : 'draw';

        if (winner === 'A') pointsA += 1;
        else if (winner === 'B') pointsB += 1;

        totalStatSumA += finalA;
        totalStatSumB += finalB;

        statRows.push({
          stat: key,
          label,
          baseA,
          baseB,
          luckDeltaA,
          luckDeltaB,
          finalA,
          finalB,
          winner,
        });
      }

      let winnerId: string | null = null;
      let winnerName: string | null = null;
      let isDraw = false;

      if (pointsA > pointsB) {
        winnerId = pa.id;
        winnerName = pa.nickname;
      } else if (pointsB > pointsA) {
        winnerId = pb.id;
        winnerName = pb.nickname;
      } else if (totalStatSumA > totalStatSumB) {
        winnerId = pa.id;
        winnerName = pa.nickname;
      } else if (totalStatSumB > totalStatSumA) {
        winnerId = pb.id;
        winnerName = pb.nickname;
      } else {
        isDraw = true;
      }

      if (isDraw) {
        draws.set(pa.id, (draws.get(pa.id) ?? 0) + 1);
        draws.set(pb.id, (draws.get(pb.id) ?? 0) + 1);
      } else if (winnerId === pa.id) {
        wins.set(pa.id, (wins.get(pa.id) ?? 0) + 1);
        losses.set(pb.id, (losses.get(pb.id) ?? 0) + 1);
      } else {
        wins.set(pb.id, (wins.get(pb.id) ?? 0) + 1);
        losses.set(pa.id, (losses.get(pa.id) ?? 0) + 1);
      }

      matches.push({
        id: `${pa.id}_vs_${pb.id}`,
        playerAId: pa.id,
        playerAName: pa.nickname,
        playerAColor: pa.color,
        playerBId: pb.id,
        playerBName: pb.nickname,
        playerBColor: pb.color,
        statRows,
        pointsA,
        pointsB,
        totalStatSumA,
        totalStatSumB,
        winnerId,
        winnerName,
        isDraw,
      });
    }
  }

  const sorted = players
    .map((p) => {
      const totals = statTotalsByPlayer.get(p.id)!;
      const totalStatSum =
        totals.intelligence +
        totals.strength +
        totals.speed +
        totals.durability +
        totals.power +
        totals.combat;
      return {
        playerId: p.id,
        nickname: p.nickname,
        color: p.color,
        isBot: p.isBot,
        wins: wins.get(p.id) ?? 0,
        draws: draws.get(p.id) ?? 0,
        losses: losses.get(p.id) ?? 0,
        totalDailyPower: p.squad.reduce((acc, s) => acc + s.hero.dailyPower, 0),
        totalStatSum,
        coinsAwarded: 0,
        squad: p.squad,
      };
    })
    .sort(
      (a, b) =>
        b.wins * 2 + b.draws - (a.wins * 2 + a.draws) ||
        b.wins - a.wins ||
        b.totalStatSum - a.totalStatSum ||
        b.totalDailyPower - a.totalDailyPower
    );

  // Tie-aware ranking (same W/D/L and same totalStatSum => same rank, e.g. 1, 1, 3)
  const standings: BattleStanding[] = [];
  for (let idx = 0; idx < sorted.length; idx++) {
    const cur = sorted[idx];
    const prev = idx > 0 ? standings[idx - 1] : null;
    const isTie =
      prev &&
      prev.wins === cur.wins &&
      prev.draws === cur.draws &&
      prev.totalStatSum === cur.totalStatSum &&
      prev.totalDailyPower === cur.totalDailyPower;
    const rank = isTie ? prev.rank : idx + 1;
    standings.push({
      ...cur,
      rank,
      coinsAwarded: coinRewardForRank(rank - 1),
    });
  }

  // Flag title decider match (between top two standings if present)
  if (standings.length >= 2) {
    const topA = standings[0].playerId;
    const topB = standings[1].playerId;
    const decider = matches.find(
      (m) =>
        (m.playerAId === topA && m.playerBId === topB) ||
        (m.playerAId === topB && m.playerBId === topA)
    );
    if (decider) decider.isTitleDecider = true;
  }

  const highlights = computeBattleHighlights(players);
  return { battleId, luckEnabled, matches, standings, highlights, utcDate };
}
