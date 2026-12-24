import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { HEROES, UNIVERSE_META } from '../src/data/heroes';
import { PacksAndCollection } from '../src/components/PacksAndCollection';
import manifest from '../shared/data/image-manifest.json';
import { ALL_UNIVERSES } from '../shared/types';

describe('Shared gallery', () => {
  it('covers every collection and has a portrait record for every ID', () => {
    for (const u of ALL_UNIVERSES) {
      const group = HEROES.filter(h => h.universe === u);
      expect(group.length).toBeGreaterThan(0);
      expect(UNIVERSE_META[u].count).toBe(group.length);
    }
    expect(Object.keys(manifest).sort()).toEqual(HEROES.map(h => h.id).sort());
  });

  it('shows the catalog without granting cards or exposing sale controls', () => {
    const html = renderToStaticMarkup(createElement(PacksAndCollection, {
      mode: 'collection', cards: [], coins: 0, onAddCards() {}, onSellCard() {}, onSpendCoins: () => false
    }));
    expect(html).toContain('Showing 24 of ' + HEROES.length);
    expect(html).not.toContain('Sell for');
    for (const u of ALL_UNIVERSES) expect(html).toContain(UNIVERSE_META[u].label);
  });
});
