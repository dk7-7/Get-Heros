import { CORE_HEROES } from './data/core-heroes';
import { BEN10_HEROES } from './data/ben-10';
import { CUSTOM_HEROES } from './data/custom-heroes';
import pokemon from './data/pokemon.json';
import dragonBall from './data/dragon-ball.json';
import naruto from './data/naruto.json';
import imported from './data/imported.json';
import type { Hero, Universe } from './types';

export const BASE_HEROES: Hero[] = [
  ...CORE_HEROES, ...pokemon, ...dragonBall, ...naruto,
  ...BEN10_HEROES, ...CUSTOM_HEROES,
] as Hero[];

export const HEROES = [...BASE_HEROES, ...(imported as Hero[])];
export const HERO_BY_ID = new Map(HEROES.map(hero => [hero.id, hero]));
if (HERO_BY_ID.size !== HEROES.length) throw new Error('Duplicate hero ID in catalog');

export function collectionSize(universe: Universe) {
  return HEROES.filter(hero => hero.universe === universe).length;
}
