import { calculateMaxBid, DEFAULT_BUDGET_PER_PLAYER, getBidQuickSteps } from '../shared/rules';
import type { HeroWithDailyPower, RoomPlayer } from '../shared/types';

export const BOT_NAMES = [
  'Nova',
  'Zed',
  'Pix',
  'Vex',
  'Kira',
  'Jax',
  'Lux',
  'Orion',
  'Echo',
  'Ryn',
];

export function decideBotAction(params: {
  bot: RoomPlayer;
  hero: HeroWithDailyPower;
  currentBid: number;
  highBidderId: string | null;
  slotsPerPlayer: number;
  budgetPerPlayer?: number;
  isOpener?: boolean;
  openerActed?: boolean;
  rng?: () => number;
}): { action: 'bid'; amount: number } | { action: 'skip' } | { action: 'wait' } {
  const {
    bot,
    hero,
    currentBid,
    highBidderId,
    slotsPerPlayer,
    budgetPerPlayer = DEFAULT_BUDGET_PER_PLAYER,
    isOpener = false,
    openerActed = true,
    rng = Math.random,
  } = params;
  if (!openerActed && !isOpener) {
    return { action: 'wait' };
  }
  if (bot.skippedThisLot || highBidderId === bot.id) {
    return { action: 'wait' };
  }

  const maxBid = calculateMaxBid(bot, slotsPerPlayer);
  if (maxBid <= currentBid) {
    if (!openerActed && isOpener && (bot.skipsLeft ?? 0) <= 0) {
      return { action: 'wait' };
    }
    return { action: 'skip' };
  }

  const { pct1, pct5 } = getBidQuickSteps(budgetPerPlayer);
  const spread = Math.max(1, Math.round(hero.suggestedPrice * 0.25));
  const variance = Math.floor(rng() * (spread * 2 + 1)) - spread;
  const maxWilling = Math.min(maxBid, Math.max(1, hero.suggestedPrice + variance));
  const nextMinBid = currentBid + pct1;

  // Opener with 0 skips left MUST bid at least $1
  if (!openerActed && isOpener && (bot.skipsLeft ?? 0) <= 0) {
    return { action: 'bid', amount: Math.min(maxBid, Math.max(1, currentBid + 1)) };
  }

  if (nextMinBid <= maxWilling && rng() < 0.72) {
    const jump = currentBid + pct5 <= maxWilling && rng() < 0.25 ? pct5 : pct1;
    const amount = Math.min(maxBid, Math.max(currentBid + 1, currentBid + jump));
    return { action: 'bid', amount };
  }

  // Everyone else (or opener with skips left) says "No thanks" / uses skip
  return { action: 'skip' };
}
