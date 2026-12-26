export type Universe =
  | 'marvel'
  | 'pokemon'
  | 'dragon-ball'
  | 'naruto'
  | 'ben-10';

export type CollectionMode = Universe | 'mixed';

export type Rarity =
  | 'common'
  | 'rare'
  | 'epic'
  | 'legendary'
  | 'ultra'
  | 'secret'
  | 'rainbow';

export type Alignment = 'Hero' | 'Villain' | 'Anti-Hero';

export interface HeroStats {
  intelligence: number;
  strength: number;
  speed: number;
  durability: number;
  power: number;
  combat: number;
}

export interface Hero {
  id: string;
  name: string;
  alias: string;
  universe: Universe;
  alignment: Alignment;
  rarity: Rarity;
  stats: HeroStats;
  role: string;
  species: string;
  emoji: string;
  accent: string;
  accentSecondary: string;
  tagline: string;
  imageUrl?: string;
  imageCredit?: string;
}

export interface HeroWithDailyPower extends Hero {
  basePower: number;
  dailyModifier: number; // -5 .. +5
  dailyPower: number; // clamp(basePower + modifier, 0, 600)
  suggestedPrice: number;
}

export interface RoomSettings {
  maxPlayers: number; // 2..10
  slotsPerPlayer: number; // 2..10 (default 5)
  skipsPerPlayer: number; // 1..10 (default 3)
  turnTimerEnabled: boolean; // default true
  decisionTimeSeconds: number; // 20..60 step 5 (default 30)
  budgetPerPlayer: number; // 50..1000 step 50 (default 100)
  luckEnabled: boolean; // default false
  collectionMode?: CollectionMode;
  universes: Universe[]; // non-empty subset
}

export interface SquadSlot {
  hero: HeroWithDailyPower;
  price: number;
  forced?: boolean;
}

export interface RoomPlayer {
  id: string;
  nickname: string;
  isHost: boolean;
  isBot: boolean;
  isReady: boolean;
  connected: boolean;
  disconnectedAt: number | null;
  budget: number;
  skipsLeft: number | null; // private to the player
  squad: SquadSlot[];
  color: string;
  hasBidThisLot: boolean;
  skippedThisLot: boolean;
  autoSkippedThisLot?: boolean; // only included for the affected viewer
}

export type RoomPhase = 'lobby' | 'bidding' | 'lot-resolved' | 'battle' | 'finished';

export interface LotResolution {
  kind: 'sold' | 'forced' | 'unsold';
  hero: HeroWithDailyPower;
  winnerId: string | null;
  winnerName: string | null;
  price: number;
  lotNumber: number;
}

export interface AuctionState {
  lotNumber: number;
  currentHero: HeroWithDailyPower;
  nextImageUrl: string | null;
  currentBid: number;
  highBidderId: string | null;
  highBidderName: string | null;
  openerId: string;
  openerName: string;
  openerActed: boolean;
  currentTurnPlayerId: string | null;
  currentTurnPlayerName: string | null;
  nextTurnPlayerId: string | null;
  nextTurnPlayerName: string | null;
  turnStartedAt: number; // epoch ms when current turn started
  turnEndsAt: number | null; // epoch ms when current turn's decision timer expires
  turnDurationMs: number;
  introEndsAt?: number | null; // epoch ms when Lot 1 "<Name> opens first" intro finishes
  lastResolution: LotResolution | null;
}

export type StatKey = keyof HeroStats;

export interface StatComparisonRow {
  stat: StatKey;
  label: string; // INT, STR, SPD, DUR, PWR, CMB
  baseA: number;
  baseB: number;
  luckDeltaA: number; // 0 when luck is off
  luckDeltaB: number; // 0 when luck is off
  finalA: number;
  finalB: number;
  winner: 'A' | 'B' | 'draw';
}

export interface BattleMatch {
  id: string;
  playerAId: string;
  playerAName: string;
  playerAColor: string;
  playerBId: string;
  playerBName: string;
  playerBColor: string;
  statRows: StatComparisonRow[];
  pointsA: number;
  pointsB: number;
  totalStatSumA: number;
  totalStatSumB: number;
  winnerId: string | null;
  winnerName: string | null;
  isDraw: boolean;
  isTitleDecider?: boolean;
}

export interface BattleStanding {
  rank: number; // tie-aware (e.g. 1, 1, 3)
  playerId: string;
  nickname: string;
  color: string;
  isBot: boolean;
  wins: number;
  draws: number;
  losses: number;
  totalDailyPower: number;
  totalStatSum: number;
  coinsAwarded: number;
  squad: SquadSlot[];
}

export interface BattleHighlight {
  hero: HeroWithDailyPower;
  ownerName: string;
  price: number;
  metricLabel: string;
}

export interface BattleHighlights {
  mvp: BattleHighlight | null;
  bestBargain: BattleHighlight | null;
  biggestSpend: BattleHighlight | null;
}

export interface BattleResults {
  battleId: string;
  luckEnabled: boolean;
  matches: BattleMatch[];
  standings: BattleStanding[];
  highlights: BattleHighlights;
  utcDate: string;
}

export interface RoomFeedItem {
  id: string;
  ts: number;
  text: string;
  kind: 'info' | 'bid' | 'skip' | 'sold' | 'forced' | 'unsold' | 'system';
}

export interface RoomSnapshot {
  code: string;
  phase: RoomPhase;
  settings: RoomSettings;
  utcDate: string;
  deckRemaining: number;
  poolSize: number;
  players: RoomPlayer[];
  auction: AuctionState | null;
  battleResults: BattleResults | null;
  feed: RoomFeedItem[];
  serverTime: number;
  isPaused?: boolean;
}

export interface SessionInfo {
  code: string;
  playerId: string;
  sessionToken: string;
  nickname: string;
}

export type SocketAck<T = Record<string, unknown>> =
  | ({ ok: true } & T)
  | { ok: false; error: string; code?: string };

export const DEFAULT_ROOM_SETTINGS: RoomSettings = {
  maxPlayers: 6,
  slotsPerPlayer: 5,
  skipsPerPlayer: 3,
  turnTimerEnabled: true,
  decisionTimeSeconds: 30,
  budgetPerPlayer: 100,
  luckEnabled: false,
  collectionMode: 'mixed',
  universes: [
    'pokemon',
    'marvel',
    'dragon-ball',
    'naruto',
    'ben-10',
  ],
};

export const ALL_UNIVERSES: Universe[] = [
  'pokemon',
  'marvel',
  'dragon-ball',
  'naruto',
  'ben-10',
];

export const CORE_UNIVERSES: Universe[] = ['marvel'];

export const PLAYER_COLORS = [
  '#2ec5d3',
  '#ffc627',
  '#e62429',
  '#a855f7',
  '#22c55e',
  '#f97316',
  '#ec4899',
  '#38bdf8',
  '#eab308',
  '#14b8a6',
];
