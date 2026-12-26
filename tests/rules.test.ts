import { describe, expect, it } from 'vitest';
import {
  calculateInitialBudget,
  calculateMaxBid,
  coinRewardForRank,
  computeBattleHighlights,
  computeTurnOrder,
  enrichHeroWithDailyPower,
  getAdjustedHeroStats,
  getBidQuickSteps,
  getDailyModifier,
  getDailyPower,
  getSuggestedPriceFromPower,
  pickNextOpener,
  pickNextTurnPlayer,
  runRoundRobinBattle,
  sanitizeNickname,
  sanitizeRoomSettings,
  shouldCloseLotEarly,
  validateBid,
  validateSkipOrOut,
} from '../shared/rules';
import { CORE_HEROES } from '../shared/data/core-heroes';
import type { RoomPlayer } from '../shared/types';

function makePlayer(overrides: Partial<RoomPlayer> = {}): RoomPlayer {
  return {
    id: 'p1',
    nickname: 'Alice',
    isHost: false,
    isBot: false,
    isReady: true,
    connected: true,
    disconnectedAt: null,
    budget: 20,
    skipsLeft: 3,
    squad: [],
    color: '#2ec5d3',
    hasBidThisLot: false,
    skippedThisLot: false,
    ...overrides,
  };
}

describe('Budget & bid limits', () => {
  it('sets initial budget from budgetPerPlayer ($50..$1000)', () => {
    expect(calculateInitialBudget(50)).toBe(50);
    expect(calculateInitialBudget(100)).toBe(100);
    expect(calculateInitialBudget(1000)).toBe(1000);
  });

  it('computes quick bid steps (+1%, +5%, +10%, at least $1)', () => {
    expect(getBidQuickSteps(50)).toEqual({ pct1: 1, pct5: 3, pct10: 5 });
    expect(getBidQuickSteps(100)).toEqual({ pct1: 1, pct5: 5, pct10: 10 });
    expect(getBidQuickSteps(1000)).toEqual({ pct1: 10, pct5: 50, pct10: 100 });
  });

  it('scales suggested prices to budget and slots', () => {
    const lowBudgetPrice = getSuggestedPriceFromPower(540, 50, 5);
    const highBudgetPrice = getSuggestedPriceFromPower(540, 1000, 5);
    expect(lowBudgetPrice).toBe(17);
    expect(highBudgetPrice).toBe(340);
  });

  it('computes maxBid = budget - (emptySlots - 1)', () => {
    expect(calculateMaxBid(makePlayer({ budget: 100, squad: [] }), 5)).toBe(96);
    expect(calculateMaxBid(makePlayer({ budget: 5, squad: [] }), 5)).toBe(1);
    expect(
      calculateMaxBid(
        makePlayer({
          budget: 10,
          squad: [
            { hero: {} as any, price: 2 },
            { hero: {} as any, price: 2 },
            { hero: {} as any, price: 2 },
            { hero: {} as any, price: 2 },
          ],
        }),
        5
      )
    ).toBe(10);
  });

  it('accepts scaled bids up to maxBid and rejects stale or over-max bids', () => {
    const p = makePlayer({ budget: 1000 });
    expect(
      validateBid({ player: p, amount: 10, currentBid: 0, highBidderId: null, slotsPerPlayer: 5 }).ok
    ).toBe(true);
    expect(
      validateBid({ player: p, amount: 100, currentBid: 10, highBidderId: 'p2', slotsPerPlayer: 5 }).ok
    ).toBe(true);
    // Stale bid
    expect(
      validateBid({ player: p, amount: 2, currentBid: 2, highBidderId: 'p2', slotsPerPlayer: 5 }).ok
    ).toBe(false);
    // Exceeds max bid
    expect(
      validateBid({
        player: makePlayer({ budget: 50 }),
        amount: 47,
        currentBid: 1,
        highBidderId: 'p2',
        slotsPerPlayer: 5,
      }).ok
    ).toBe(false);
  });
});

describe('Turn-based round-robin rules', () => {
  it('picks next eligible turn player in seat order, skipping leader, passed, and disconnected seats', () => {
    const p1 = makePlayer({ id: 'p1', nickname: 'Alice' });
    const p2 = makePlayer({ id: 'p2', nickname: 'Bob', skippedThisLot: true });
    const p3 = makePlayer({ id: 'p3', nickname: 'Charlie', connected: false });
    const p4 = makePlayer({ id: 'p4', nickname: 'Diana' });

    const { current, next } = computeTurnOrder([p1, p2, p3, p4], 'p1', null, 5);
    expect(current?.id).toBe('p1');
    expect(next?.id).toBe('p4');

    const afterBid = pickNextTurnPlayer([p1, p2, p3, p4], 'p1', 'p1', 5);
    expect(afterBid?.id).toBe('p4');
  });

  it('rejects out-of-turn bids and skips', () => {
    const p1 = makePlayer({ id: 'p1', skipsLeft: 2 });
    const p2 = makePlayer({ id: 'p2', skipsLeft: 2 });
    expect(
      validateBid({
        player: p2,
        amount: 2,
        currentBid: 1,
        highBidderId: 'p1',
        slotsPerPlayer: 5,
        openerId: 'p1',
        openerActed: true,
        currentTurnPlayerId: 'p1',
      }).ok
    ).toBe(false);
    expect(
      validateSkipOrOut({
        player: p2,
        highBidderId: 'p1',
        slotsPerPlayer: 5,
        openerId: 'p1',
        openerActed: true,
        currentTurnPlayerId: 'p1',
      }).ok
    ).toBe(false);
  });
});

describe('Opener, skips & No thanks', () => {
  it('blocks non-openers from bidding or skipping before opener acts', () => {
    const opener = makePlayer({ id: 'p1', skipsLeft: 2 });
    const other = makePlayer({ id: 'p2', skipsLeft: 2 });

    expect(
      validateBid({
        player: other,
        amount: 1,
        currentBid: 0,
        highBidderId: null,
        slotsPerPlayer: 5,
        openerId: opener.id,
        openerActed: false,
      }).ok
    ).toBe(false);

    expect(
      validateSkipOrOut({
        player: other,
        highBidderId: null,
        slotsPerPlayer: 5,
        openerId: opener.id,
        openerActed: false,
      }).ok
    ).toBe(false);
  });

  it('allows opener to use 1 skip when skipsLeft > 0, and blocks skip when skipsLeft === 0', () => {
    const openerWithSkips = makePlayer({ id: 'p1', skipsLeft: 2 });
    const res1 = validateSkipOrOut({
      player: openerWithSkips,
      highBidderId: null,
      slotsPerPlayer: 5,
      openerId: openerWithSkips.id,
      openerActed: false,
    });
    expect(res1).toEqual({ ok: true, spendsSkip: true });

    const openerNoSkips = makePlayer({ id: 'p1', skipsLeft: 0 });
    const res0 = validateSkipOrOut({
      player: openerNoSkips,
      highBidderId: null,
      slotsPerPlayer: 5,
      openerId: openerNoSkips.id,
      openerActed: false,
    });
    expect(res0.ok).toBe(false);
  });

  it('makes "No thanks" free for non-openers and for outbid opener after opener acted', () => {
    const opener = makePlayer({ id: 'p1', skipsLeft: 1, hasBidThisLot: true });
    const other = makePlayer({ id: 'p2', skipsLeft: 0, hasBidThisLot: false });

    expect(
      validateSkipOrOut({
        player: other,
        highBidderId: 'p1',
        slotsPerPlayer: 5,
        openerId: opener.id,
        openerActed: true,
      })
    ).toEqual({ ok: true, spendsSkip: false });

    // Opener was outbid by p3 => "No thanks" is free
    expect(
      validateSkipOrOut({
        player: opener,
        highBidderId: 'p3',
        slotsPerPlayer: 5,
        openerId: opener.id,
        openerActed: true,
      })
    ).toEqual({ ok: true, spendsSkip: false });

    // A bid already exists even if openerActed wasn't flipped yet => "No thanks" is free
    expect(
      validateSkipOrOut({
        player: opener,
        highBidderId: 'p3',
        slotsPerPlayer: 5,
        openerId: opener.id,
        openerActed: false,
      })
    ).toEqual({ ok: true, spendsSkip: false });
  });

  it('rotates opener skipping full squads and disconnected human players', () => {
    const p1 = makePlayer({ id: 'p1', connected: true, squad: [] });
    const p2Full = makePlayer({
      id: 'p2',
      connected: true,
      squad: [{ hero: {} as any, price: 1 }, { hero: {} as any, price: 1 }],
    });
    const p3Disconnected = makePlayer({ id: 'p3', connected: false, isBot: false, squad: [] });
    const p4 = makePlayer({ id: 'p4', connected: true, squad: [] });

    const pick1 = pickNextOpener([p1, p2Full, p3Disconnected, p4], 0, 2);
    expect(pick1?.opener.id).toBe('p4');
    expect(pick1?.openerIndex).toBe(3);

    const pick2 = pickNextOpener([p1, p2Full, p3Disconnected, p4], 3, 2);
    expect(pick2?.opener.id).toBe('p1');
    expect(pick2?.openerIndex).toBe(0);
  });

  it('closes lot early once everyone except leader (or everyone when unsold) is out', () => {
    const players = [
      makePlayer({ id: 'p1', hasBidThisLot: true, skippedThisLot: false }),
      makePlayer({ id: 'p2', skippedThisLot: true }),
      makePlayer({ id: 'p3', skippedThisLot: true }),
    ];
    expect(shouldCloseLotEarly(players, 'p1', 5)).toBe(true);
    expect(shouldCloseLotEarly([players[0], makePlayer({ id: 'p2', skippedThisLot: false })], 'p1', 5)).toBe(false);
    expect(
      shouldCloseLotEarly(
        [makePlayer({ id: 'p1', skippedThisLot: true }), makePlayer({ id: 'p2', skippedThisLot: true })],
        null,
        5
      )
    ).toBe(true);
  });
});

describe('Daily Power Level', () => {
  const hulk = CORE_HEROES.find((h) => h.id === 'hulk')!;

  it('is deterministic for a given heroId + UTC date and bounded to [-5, +5]', () => {
    const m1 = getDailyModifier('hulk', '2026-12-24');
    const m2 = getDailyModifier('hulk', '2026-12-24');
    expect(m1).toBe(m2);
    expect(m1).toBeGreaterThanOrEqual(-5);
    expect(m1).toBeLessThanOrEqual(5);
  });

  it('dailyPower equals sum of the 6 daily-adjusted stats clamped [0, 100]', () => {
    const info = getDailyPower(hulk, '2026-12-24');
    const enriched = enrichHeroWithDailyPower(hulk, '2026-12-24');
    const adj = getAdjustedHeroStats(enriched);
    const sumAdj =
      adj.intelligence + adj.strength + adj.speed + adj.durability + adj.power + adj.combat;
    expect(info.dailyPower).toBeGreaterThanOrEqual(0);
    expect(info.dailyPower).toBeLessThanOrEqual(600);
    expect(info.dailyPower).toBe(sumAdj);
  });
});

describe('Settings & coin rewards', () => {
  it('validates room setting bounds', () => {
    expect(
      sanitizeRoomSettings({
        maxPlayers: 10,
        slotsPerPlayer: 5,
        skipsPerPlayer: 3,
        budgetPerPlayer: 1000,
        luckEnabled: true,
        universes: ['pokemon', 'naruto'],
      }).ok
    ).toBe(true);
    const defaultSettings = sanitizeRoomSettings({
      maxPlayers: 2,
      slotsPerPlayer: 5,
      skipsPerPlayer: 3,
      budgetPerPlayer: 50,
      universes: ['marvel'],
    });
    expect(defaultSettings.ok).toBe(true);
    if (defaultSettings.ok) {
      expect(defaultSettings.settings.turnTimerEnabled).toBe(true);
      expect(defaultSettings.settings.decisionTimeSeconds).toBe(30);
    }

    const timerOffSettings = sanitizeRoomSettings({
      maxPlayers: 2,
      slotsPerPlayer: 5,
      skipsPerPlayer: 3,
      turnTimerEnabled: false,
      decisionTimeSeconds: 45,
      budgetPerPlayer: 50,
      universes: ['marvel'],
    });
    expect(timerOffSettings.ok).toBe(true);
    if (timerOffSettings.ok) {
      expect(timerOffSettings.settings.turnTimerEnabled).toBe(false);
      expect(timerOffSettings.settings.decisionTimeSeconds).toBe(45);
    }

    expect(
      sanitizeRoomSettings({
        maxPlayers: 2,
        slotsPerPlayer: 5,
        skipsPerPlayer: 3,
        decisionTimeSeconds: 20,
        budgetPerPlayer: 50,
        universes: ['marvel'],
      }).ok
    ).toBe(true);
    expect(
      sanitizeRoomSettings({
        maxPlayers: 2,
        slotsPerPlayer: 5,
        skipsPerPlayer: 3,
        decisionTimeSeconds: 60,
        budgetPerPlayer: 50,
        universes: ['marvel'],
      }).ok
    ).toBe(true);
    // Invalid decision time (out of bounds or not step of 5)
    expect(
      sanitizeRoomSettings({
        maxPlayers: 2,
        slotsPerPlayer: 5,
        skipsPerPlayer: 3,
        decisionTimeSeconds: 15,
        budgetPerPlayer: 50,
        universes: ['marvel'],
      }).ok
    ).toBe(false);
    expect(
      sanitizeRoomSettings({
        maxPlayers: 2,
        slotsPerPlayer: 5,
        skipsPerPlayer: 3,
        decisionTimeSeconds: 65,
        budgetPerPlayer: 50,
        universes: ['marvel'],
      }).ok
    ).toBe(false);
    expect(
      sanitizeRoomSettings({
        maxPlayers: 2,
        slotsPerPlayer: 5,
        skipsPerPlayer: 3,
        decisionTimeSeconds: 22,
        budgetPerPlayer: 50,
        universes: ['marvel'],
      }).ok
    ).toBe(false);

    // Invalid budget step / bounds
    expect(
      sanitizeRoomSettings({
        maxPlayers: 2,
        slotsPerPlayer: 5,
        skipsPerPlayer: 3,
        budgetPerPlayer: 75,
        universes: ['marvel'],
      }).ok
    ).toBe(false);
    expect(
      sanitizeRoomSettings({
        maxPlayers: 2,
        slotsPerPlayer: 5,
        skipsPerPlayer: 3,
        budgetPerPlayer: 1050,
        universes: ['marvel'],
      }).ok
    ).toBe(false);
    expect(
      sanitizeRoomSettings({
        maxPlayers: 11,
        slotsPerPlayer: 5,
        skipsPerPlayer: 3,
        universes: ['marvel'],
      }).ok
    ).toBe(false);
    expect(
      sanitizeRoomSettings({
        maxPlayers: 2,
        slotsPerPlayer: 5,
        skipsPerPlayer: 3,
        universes: [],
      }).ok
    ).toBe(false);
  });

  it('sanitizes nicknames cleanly', () => {
    expect(sanitizeNickname('  Nova  ').ok).toBe(true);
    expect(sanitizeNickname('').ok).toBe(false);
    expect(sanitizeNickname('A'.repeat(19)).ok).toBe(false);
  });

  it('awards 150 / 90 / 50 / 20 coins by rank', () => {
    expect(coinRewardForRank(0)).toBe(150);
    expect(coinRewardForRank(1)).toBe(90);
    expect(coinRewardForRank(2)).toBe(50);
    expect(coinRewardForRank(3)).toBe(20);
    expect(coinRewardForRank(9)).toBe(20);
  });
});

describe('Round-robin battle, ties & highlights', () => {
  const hulk = enrichHeroWithDailyPower(CORE_HEROES.find((h) => h.id === 'hulk')!, '2026-12-24');
  const widow = enrichHeroWithDailyPower(
    CORE_HEROES.find((h) => h.id === 'black-widow')!,
    '2026-12-24'
  );

  it('applies daily modifier across all 6 stats clamped to [0, 100]', () => {
    const enriched = enrichHeroWithDailyPower(hulk, '2026-12-24');
    const adj = getAdjustedHeroStats(enriched);
    expect(adj.strength).toBe(
      Math.max(0, Math.min(100, enriched.stats.strength + enriched.dailyModifier))
    );
    expect(adj.intelligence).toBe(
      Math.max(0, Math.min(100, enriched.stats.intelligence + enriched.dailyModifier))
    );
  });

  it('computes tie-aware ranks, draws, and coins with luck off', () => {
    const p1 = makePlayer({ id: 'a', nickname: 'A', squad: [{ hero: hulk, price: 6 }] });
    const p2 = makePlayer({ id: 'b', nickname: 'B', squad: [{ hero: hulk, price: 6 }] });
    const p3 = makePlayer({ id: 'c', nickname: 'C', squad: [{ hero: widow, price: 1 }] });
    const res = runRoundRobinBattle([p1, p2, p3], '2026-12-24', () => 0.5, 'test-battle-1', false);
    expect(res.battleId).toBe('test-battle-1');
    expect(res.luckEnabled).toBe(false);
    expect(res.matches).toHaveLength(3);
    expect(res.matches.some((m) => m.isTitleDecider)).toBe(true);

    // A vs B have identical squad => draw with 0 luck deltas
    const ab = res.matches.find((m) => m.playerAId === 'a' && m.playerBId === 'b')!;
    expect(ab.isDraw).toBe(true);
    expect(ab.winnerId).toBeNull();
    expect(ab.statRows.every((r) => r.luckDeltaA === 0 && r.luckDeltaB === 0)).toBe(true);

    // A and B tie for 1st place
    expect(res.standings[0].rank).toBe(1);
    expect(res.standings[1].rank).toBe(1);
    expect(res.standings[0].draws).toBe(1);
    expect(res.standings[0].coinsAwarded).toBe(150);
    expect(res.standings[1].coinsAwarded).toBe(150);
  });

  it('applies -10% to +10% luck per stat when luckEnabled is true', () => {
    const p1 = makePlayer({ id: 'a', nickname: 'A', squad: [{ hero: hulk, price: 10 }] });
    const p2 = makePlayer({ id: 'b', nickname: 'B', squad: [{ hero: widow, price: 5 }] });
    // rng = 1 => +10%, rng = 0 => -10%
    let toggle = false;
    const rng = () => {
      toggle = !toggle;
      return toggle ? 0.9999 : 0;
    };
    const res = runRoundRobinBattle([p1, p2], '2026-12-24', rng, 'luck-on', true);
    expect(res.luckEnabled).toBe(true);
    const match = res.matches[0];
    expect(match.statRows).toHaveLength(6);
    for (const row of match.statRows) {
      expect(row.luckDeltaA).toBeGreaterThanOrEqual(0);
      expect(row.luckDeltaB).toBeLessThanOrEqual(0);
      expect(Math.abs(row.luckDeltaA)).toBeLessThanOrEqual(Math.ceil(row.baseA * 0.1));
      expect(Math.abs(row.luckDeltaB)).toBeLessThanOrEqual(Math.ceil(row.baseB * 0.1));
    }
  });

  it('breaks stat-point ties using total sum of all 6 stat totals', () => {
    const customA = {
      ...hulk,
      id: 'custom-a',
      dailyModifier: 0,
      stats: { intelligence: 50, strength: 50, speed: 50, durability: 40, power: 40, combat: 40 },
    };
    const customB = {
      ...hulk,
      id: 'custom-b',
      dailyModifier: 0,
      stats: { intelligence: 49, strength: 49, speed: 49, durability: 90, power: 90, combat: 90 },
    };
    const p1 = makePlayer({ id: 'a', nickname: 'A', squad: [{ hero: customA, price: 10 }] });
    const p2 = makePlayer({ id: 'b', nickname: 'B', squad: [{ hero: customB, price: 10 }] });
    const res = runRoundRobinBattle([p1, p2], '2026-12-24', () => 0.5, 'tiebreak', false);
    const m = res.matches[0];
    expect(m.pointsA).toBe(3);
    expect(m.pointsB).toBe(3);
    expect(m.isDraw).toBe(false);
    expect(m.winnerId).toBe('b');
  });

  it('handles 2-player battles cleanly', () => {
    const p1 = makePlayer({ id: 'a', nickname: 'A', squad: [{ hero: hulk, price: 7 }] });
    const p2 = makePlayer({ id: 'b', nickname: 'B', squad: [{ hero: widow, price: 1 }] });
    const res = runRoundRobinBattle([p1, p2], '2026-12-24', () => 0.5, 'two-p');
    expect(res.matches).toHaveLength(1);
    expect(res.standings[0].rank).toBe(1);
    expect(res.standings[1].rank).toBe(2);
    expect(res.standings[0].coinsAwarded).toBe(150);
    expect(res.standings[1].coinsAwarded).toBe(90);
  });

  it('picks MVP, best bargain, and biggest spend accurately', () => {
    const p1 = makePlayer({ id: 'a', nickname: 'A', squad: [{ hero: hulk, price: 10 }] });
    const p2 = makePlayer({ id: 'b', nickname: 'B', squad: [{ hero: widow, price: 1 }] });
    const h = computeBattleHighlights([p1, p2]);
    expect(h.mvp?.hero.id).toBe('hulk');
    expect(h.biggestSpend?.hero.id).toBe('hulk');
    expect(h.biggestSpend?.price).toBe(10);
    expect(h.bestBargain?.hero.id).toBe('black-widow');
  });
});
