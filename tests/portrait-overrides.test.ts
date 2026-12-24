import { expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { HERO_BY_ID } from '../shared/catalog';
import overrides from '../shared/data/portrait-overrides.json';
import { getHeroImage } from '../shared/image-manifest';

it('keeps downloaded portraits and their thumbnails paired with active cards', () => {
  const used = new Set<string>();
  for (const [id, file] of Object.entries(overrides)) {
    expect(HERO_BY_ID.has(id), id).toBe(true);
    const { card, thumb } = getHeroImage(id);
    expect(card).toBe('/heroes/' + encodeURIComponent(file));
    expect(thumb).toBe('/heroes/mapped-thumbs/' + id + '.webp');
    for (const url of [card!, thumb!]) {
      expect(used.has(url), url).toBe(false);
      expect(existsSync('public' + decodeURIComponent(url)), url).toBe(true);
      used.add(url);
    }
  }
});
